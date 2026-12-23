import { useSelect, useDispatch } from "@wordpress/data";
import isEqual from "lodash/isEqual";
import apiFetch from "@wordpress/api-fetch";

import { __, sprintf } from "@wordpress/i18n";

import "./editor.scss";
import RelationEdit from "./relation-edit";
import {
	useBlockProps,
	useInnerBlocksProps,
	InspectorControls,
	__experimentalPanelColorGradientSettings as PanelColorGradientSettings,
} from "@wordpress/block-editor";

import {
	PanelBody,
	PanelRow,
	RadioControl,
	CheckboxControl,
	Notice,
	RangeControl,
	TextControl,
	SelectControl,
	ToggleControl,
} from "@wordpress/components";
import { useEffect, useMemo, useState, useRef } from "@wordpress/element";

import {
	ArchiveSelectControl,
	TermChoiceControl,
	FieldChoiceControl,
	useRebuildChangeField,
	serializeBlockTree,
	createBlockTree,
	getPeriodQuery,
	restFieldes,
	useIsIframeMobile,
} from "itmar-block-packages";

//階層化されたフィールドオブジェクトを.つなぎの文字列にする関数
const custumFieldsToString = (obj, prefix = "") => {
	return Object.entries(obj).flatMap(([key, value]) => {
		const fieldName = prefix ? `${prefix}.${key}` : key; //prefixはグループ名

		/*
		 * グループ（オブジェクト）だけを、.つなぎに展開する。配列（ギャラリーなど、複数の値を持つ1つのフィールド）は、
		 * 展開せず、そのフィールドの名前のままにする。以前は、acf_gallery という名前のときだけ展開しなかったので、
		 * 別の名前のギャラリー（acf_figure など）が、読み込みのたびに選択から消えていた。
		 */
		if (typeof value === "object" && value !== null && !Array.isArray(value)) {
			return custumFieldsToString(value, fieldName);
		} else {
			return fieldName;
		}
	});
};

const addClassName = (className = "", addClass) => {
	const classes = String(className || "")
		.split(" ")
		.filter(Boolean);

	return classes.includes(addClass)
		? classes.join(" ")
		: [...classes, addClass].join(" ");
};

const mapBlockTree = (block, mapper) => {
	const mapped = mapper(block);
	return {
		...mapped,
		innerBlocks: (mapped.innerBlocks || []).map((innerBlock) =>
			mapBlockTree(innerBlock, mapper),
		),
	};
};

const walkBlocks = (blocks, callback) => {
	blocks.forEach((block) => {
		callback(block);
		if (block.innerBlocks?.length) {
			walkBlocks(block.innerBlocks, callback);
		}
	});
};

const hasBlockName = (blocks, blockName) => {
	let found = false;
	walkBlocks(blocks || [], (block) => {
		if (block.name === blockName) found = true;
	});
	return found;
};

const normalizeGallerySlideClass = (blocks) =>
	(blocks || []).map((block) =>
		mapBlockTree(block, (currentBlock) => {
			if (currentBlock.name !== "itmar/slide-mv") return currentBlock;

			return {
				...currentBlock,
				attributes: {
					...(currentBlock.attributes || {}),
					className: addClassName(
						currentBlock.attributes?.className,
						"sp_field_acf_gallery",
					),
				},
			};
		}),
	);

/*
 * この中に置けるブロック。ここの中身は「カードのひな型」として投稿の数だけ
 * 複製されるので、ページ送りや絞り込みのような1つしか要らないブロックを
 * 入れてはいけない（入れてもひな型の一部として複製されるだけ）。
 */
const ALLOWED_BLOCKS = [
	"itmar/design-group",
	"itmar/design-title",
	"core/image",
	"core/paragraph",
	"itmar/design-button",
	"core/video",
];

/*
 * 投稿の中の Slide MV に置いたときは、その投稿の「投稿オブジェクト」フィールドの記事を使う（relation-edit.tsx）。
 */
export default function Edit(props) {
	const { clientId, attributes, setAttributes } = props;
	const field = useSelect(
		(select) => {
			const store = select("core/block-editor") as any;
			const parents = store.getBlockParents(clientId);
			const parent = store.getBlock(parents[parents.length - 1]);
			if (
				parent?.name !== "itmar/slide-mv" ||
				!store.getBlockParentsByBlockName(clientId, "itmar/pickup-posts").length
			) {
				return undefined;
			}
			return String(parent.attributes?.className || "").match(
				/(?:^|\s)sp_field_acf_(\S+)/,
			)?.[1];
		},
		[clientId],
	);

	//ほかの場所へ移したときは、通常の Pickup Posts に戻す
	useEffect(() => {
		if (!field && attributes.relationField) {
			setAttributes({ relationField: undefined });
		}
	}, [field]);

	return field ? (
		<RelationEdit {...props} field={field} />
	) : (
		<PickupEdit {...props} />
	);
}

function PickupEdit({ attributes, setAttributes, clientId }) {
	const {
		pickupId,
		pickupType,
		pickupQuery,
		selectedSlug,
		selectedRest,
		choiceTerms,
		dispTaxonomies,
		taxRelateType,
		choiceFields,
		choicePeriod,
		searchWord,
		searchFields,
		numberOfItems,
		scrollLink,
		orderBy,
		order,
		cardLayout,
		cardColumns,
		cardColumnsMobile,
		cardGap,
		cardAlign,
		showRank,
		rankShape,
		rankColor1,
		rankColor2,
		rankColor3,
		posts,
		numberOfTotal,
		currentPage,
		blockMap,
		blocksAttributesArray,
		emptyMessageAttributes,
		emptyGroupAttributes,
	} = attributes;

	// InspectorControls may be unmounted when this block is not selected. Keep
	// saved taxonomy selections valid independently of the settings panel.
	const [taxonomyRegistration, setTaxonomyRegistration] = useState<{
		slug: string;
		taxonomies: string[];
	} | null>(null);
	useEffect(() => {
		if (!selectedSlug) return;
		let cancelled = false;
		apiFetch<{ taxonomies?: string[] }>({ path: `/wp/v2/types/${selectedSlug}` })
			.then((postType) => {
				if (!cancelled && Array.isArray(postType?.taxonomies) &&
					postType.taxonomies.every((slug) => typeof slug === "string")) {
					setTaxonomyRegistration({ slug: selectedSlug, taxonomies: postType.taxonomies });
				}
			})
			.catch(() => { /* A failed lookup must not clear saved settings. */ });
		return () => { cancelled = true; };
	}, [selectedSlug]);
	useEffect(() => {
		if (!taxonomyRegistration || taxonomyRegistration.slug !== selectedSlug) return;
		const allowed = new Set(taxonomyRegistration.taxonomies);
		const nextDisplay = dispTaxonomies.filter((slug) => allowed.has(slug));
		const nextTerms = choiceTerms.filter((item) => allowed.has(item.taxonomy));
		const updates: Record<string, unknown> = {};
		if (!isEqual(nextDisplay, dispTaxonomies)) updates.dispTaxonomies = nextDisplay;
		if (!isEqual(nextTerms, choiceTerms)) updates.choiceTerms = nextTerms;
		if (Object.keys(updates).length) setAttributes(updates);
	}, [taxonomyRegistration, selectedSlug, dispTaxonomies, choiceTerms, setAttributes]);

	//エディターのプレビューがモバイル幅か
	const isMobile = useIsIframeMobile();

	// dispatch関数を取得
	const { replaceInnerBlocks, updateBlockAttributes } =
		useDispatch("core/block-editor");

	const style_disp = [
		__("For landscape images, odd numbers", "query-bloks"),
		__("For landscape images, even numbers", "query-bloks"),
		__("For portrait images, odd numbers", "query-bloks"),
		__("For portrait images, even numbers", "query-bloks"),
	];

	//インナーブロックのひな型を用意
	const TEMPLATE = [];
	const blockProps = useBlockProps({
		className: showRank
			? `has-rank${rankShape === "square" ? " rank-square" : ""}`
			: undefined,
		style: showRank
			? {
					...(rankColor1 ? { "--rank-color-1": rankColor1 } : {}),
					...(rankColor2 ? { "--rank-color-2": rankColor2 } : {}),
					...(rankColor3 ? { "--rank-color-3": rankColor3 } : {}),
			  }
			: undefined,
	});
	const innerBlocksProps = useInnerBlocksProps(blockProps, {
		allowedBlocks: ALLOWED_BLOCKS,
		template: TEMPLATE,
		templateLock: false,
	});

	//置けないブロックが入っていないかを見る（貼り付けや移植で入ることがある）
	const blockTitle = useSelect(
		(select) => (name) =>
			select("core/blocks").getBlockType(name)?.title ?? name,
		[],
	);

	//第一階層のインナーブロックの取得
	const { innerBlocks, parentBlock, parentId } = useSelect(
		(select) => {
			const { getBlocks, getBlockParents, getBlock } =
				select("core/block-editor");
			const parentIds = getBlockParents(clientId);
			return {
				innerBlocks: getBlocks(clientId),
				parentBlock:
					parentIds.length > 0
						? getBlock(parentIds[parentIds.length - 1])
						: null,
				parentId: parentIds[parentIds.length - 1],
			};
		},
		[clientId],
	);

	//ブロック属性の更新処理
	//置けないブロックの名前（インスペクターと編集領域で知らせる）
	const forbiddenBlocks = useMemo(
		() =>
			(innerBlocks || [])
				.filter((block) => !ALLOWED_BLOCKS.includes(block.name))
				.map((block) => blockTitle(block.name)),
		[innerBlocks],
	);


	const lastSerializedRef = useRef(""); // 前回の内容（文字列）を保持
	const isRebuildingRef = useRef(false);

	useEffect(() => {
		if (isRebuildingRef.current) return;
		if (parentBlock?.name === "itmar/slide-mv") return;
		if (!innerBlocks || innerBlocks.length === 0) return;

		const serialized = innerBlocks.map(serializeBlockTree);

		const nextStr = JSON.stringify(serialized);

		// 内容が同じなら setAttributes しない（再レンダリング抑制）
		if (nextStr === lastSerializedRef.current) return;

		lastSerializedRef.current = nextStr;
		setAttributes({ blocksAttributesArray: serialized });
	}, [innerBlocks, setAttributes]);
	//親がitmar/slide-mvの場合のブロック属性の更新処理
	useEffect(() => {
		if (isRebuildingRef.current) return;

		if (!parentBlock || parentBlock.name !== "itmar/slide-mv") return;

		//スライドのデザインは、slide-mv の中に置かれた design-group をすべて記録する
		//（以前は「同時に見せる枚数 + 2」で打ち切っていたため、背景用の1枚表示では3件で止まっていた）
		const slideBlocks = parentBlock.innerBlocks.filter(
			(block) => block.name !== "itmar/pickup-posts",
		);
		const slide_innerBlocks =
			pickupType === "single" ? slideBlocks.slice(0, 1) : slideBlocks;

		if (slide_innerBlocks.length === 0) return;

		const serialized = slide_innerBlocks.map(serializeBlockTree);

		// すでに同じ内容なら setAttributes しない
		if (!isEqual(serialized, attributes.blocksAttributesArray)) {
			setAttributes({ blocksAttributesArray: serialized });
		}
	}, [
		parentBlock?.innerBlocks,
		parentBlock?.name,
		pickupType,
	]);

	//ポストタイプによってblockMapに書き込まれたカスタムフィールドの情報を更新
	useEffect(() => {
		//ポストタイプの指定がないときは処理しない
		if (selectedRest) {
			const fetchData = async () => {
				try {
					//フィールド情報を取得
					const fetchFields = await restFieldes(selectedRest);

					//フィールド情報からカスタムフィールド情報を抜き出し
					const customFieldsObj = {
						...Object.entries(fetchFields[0].meta).reduce(
							(acc, [key, value]) => ({
								...acc,
								[`meta_${key}`]: value,
							}),
							{},
						),
						...Object.entries(fetchFields[0].acf)
							// acf は「同名で _source があるもののベース側を除く」
							.filter(([key]) => !key.endsWith("_source"))
							.reduce(
								(acc, [key, value]) => ({
									...acc,
									[`acf_${key}`]: value,
								}),
								{},
							),
					};

					//カスタムフィール情報を平坦化して_acf_changedとfootnotesを除外
					const customFieldsArray = custumFieldsToString(
						customFieldsObj,
					).filter(
						(field) =>
							field !== "meta__acf_changed" && field !== "meta_footnotes",
					);

					//プレフィックスを削除した配列
					// const normalizedFieldsArray = customFieldsArray.map((field) =>
					// 	field.replace(/^(meta_|acf_)/, ""),
					// );

					// カスタムフィールド情報にないものをフィルタリング
					// これらのキーは常に保持する
					const alwaysKeep = [
						"title",
						"content",
						"date",
						"excerpt",
						"featured_media",
						"link",
					];
					const keepSelectedGroupFields = choiceFields.filter(
						(field) =>
							typeof field === "string" &&
							field.includes(".") &&
							(field.startsWith("acf_") || field.startsWith("meta_")),
					);
					const validFields = [
						...customFieldsArray,
						...alwaysKeep,
						...keepSelectedGroupFields,
					];
					const filteredBlockMap = Object.fromEntries(
						Object.entries(blockMap).filter(([key]) =>
							validFields.includes(key),
						),
					);

					customFieldsArray.forEach((field) => {
						if (!filteredBlockMap.hasOwnProperty(field)) {
							filteredBlockMap[field] = "itmar/design-title";
						}
					});

					//blockMapを書き換え
					const newBlockMap = {
						...filteredBlockMap,
					};

					setAttributes({ blockMap: newBlockMap });
					//choiceFieldsから登録されていないカスタムフィールドを除外
					const filterChoiceFields = choiceFields.filter((field) =>
						validFields.includes(field),
					);
					setAttributes({ choiceFields: filterChoiceFields });
				} catch (error) {
					console.error("Error fetching data:", error.message);
				}
			};
			fetchData();
		}
	}, [selectedRest]);

	//フィールド選択による表示ブロック情報の生成
	const selectedFields = useMemo(
		() =>
			choiceFields
				.map((key) => {
					const block = blockMap[key];
					if (!block) return null; // blockMapにないキーはスキップ

					return {
						key, // そのままキー
						label: __(key, "query-blocks"), // ラベルはキーをもとに翻訳
						block, // 値はblockMapの値
					};
				})
				.filter(Boolean),
		[choiceFields, blockMap],
	);

	const hasExistingGallerySlide =
		parentBlock?.name === "itmar/slide-mv" &&
		(hasBlockName(parentBlock.innerBlocks, "itmar/slide-mv") ||
			hasBlockName(blocksAttributesArray, "itmar/slide-mv"));

	const rebuildSelectedFields = hasExistingGallerySlide
		? selectedFields.filter(
				(field) =>
					!(field.key === "acf_gallery" && field.block === "itmar/slide-mv"),
		  )
		: selectedFields;

	//slide-mv の中の Pickup Posts では、スライドのデザインは、slide-mv に置かれた design-group をそのまま使う。
	//（保存済みの記録を使うと、記録より多く置いたスライドが、再構成のたびに空のスライドに置き換わる）
	const isInSlideMv = parentBlock?.name === "itmar/slide-mv";
	//エディターでも、フロントと同じ列の並びで見せる（複数投稿・カードを並べるレイアウトのとき）
	const isRowPreview =
		cardLayout === "row" && pickupType === "multi" && !isInSlideMv;
	const slideDesignBlocks = isInSlideMv
		? (parentBlock?.innerBlocks || []).filter(
				(block) => block.name !== "itmar/pickup-posts",
		  )
		: [];
	const useSlideDesigns =
		isInSlideMv && pickupType !== "single" && slideDesignBlocks.length > 0;
	const rebuildSourceArray = useSlideDesigns
		? slideDesignBlocks.map(serializeBlockTree)
		: blocksAttributesArray;

	const rebuildBlocksAttributesArray = hasExistingGallerySlide
		? normalizeGallerySlideClass(rebuildSourceArray)
		: rebuildSourceArray;

	useEffect(() => {
		const gallerySlideField = selectedFields.find(
			(field) =>
				field.key === "acf_gallery" && field.block === "itmar/slide-mv",
		);
		if (!gallerySlideField) return;

		const fieldClass = "sp_field_acf_gallery";
		const targetBlocks =
			parentBlock?.name === "itmar/slide-mv"
				? parentBlock.innerBlocks
				: innerBlocks;

		walkBlocks(targetBlocks || [], (block) => {
			if (block.name !== "itmar/slide-mv") return;

			const className = addClassName(block.attributes?.className, fieldClass);
			if (className !== block.attributes?.className) {
				updateBlockAttributes(block.clientId, { className });
			}
		});

		const normalizedBlocks = normalizeGallerySlideClass(blocksAttributesArray);

		if (!isEqual(normalizedBlocks, blocksAttributesArray)) {
			setAttributes({ blocksAttributesArray: normalizedBlocks });
		}
	}, [
		selectedFields,
		innerBlocks,
		parentBlock?.innerBlocks,
		parentBlock?.name,
		blocksAttributesArray,
		updateBlockAttributes,
		setAttributes,
	]);

	//表示フィールド変更によるインナーブロックの再構成
	//ペースト対象のチェック配列
	//デザインが1つだけのレイアウト（縦に並べる single / 横に並べる row）。スライダーの中では使わない
	const oneDesign =
		!isInSlideMv &&
		pickupType === "multi" &&
		(cardLayout === "single" || cardLayout === "row");
	const sectionCount =
		pickupType === "single"
			? 1
			: useSlideDesigns
			? slideDesignBlocks.length
			: isInSlideMv
			? (parentBlock?.attributes?.slideInfo?.defaultPerView || 0) + 2
			: oneDesign
			? 1
			: 4;
	const domType = parentBlock?.name === "itmar/slide-mv" ? "div" : "form";
	const insert_id =
		parentBlock?.name === "itmar/slide-mv" ? parentId : clientId;

	//ユニットが足りないとき（1つのレイアウトから4スタイルに戻したとき）は、先頭のデザインを複製して埋める
	const paddedBlocksAttributesArray =
		!isInSlideMv &&
		rebuildBlocksAttributesArray.length >= 1 &&
		rebuildBlocksAttributesArray.length < sectionCount
			? [
					...rebuildBlocksAttributesArray,
					...Array.from(
						{ length: sectionCount - rebuildBlocksAttributesArray.length },
						() => JSON.parse(JSON.stringify(rebuildBlocksAttributesArray[0])),
					),
			  ]
			: rebuildBlocksAttributesArray;

	useRebuildChangeField(
		paddedBlocksAttributesArray,
		rebuildSelectedFields,
		pickupType,
		dispTaxonomies,
		sectionCount,
		domType,
		clientId,
		insert_id,
		"query_blocks",
		(blocksArray) => {
			isRebuildingRef.current = true;

			const serialized = blocksArray.map(serializeBlockTree);
			lastSerializedRef.current = JSON.stringify(serialized);

			setAttributes({ blocksAttributesArray: serialized });

			setTimeout(() => {
				isRebuildingRef.current = false;
			}, 0);
		},
	);

	//ペースト対象のチェック配列
	const [isCopyChecked, setIsCopyChecked] = useState([]);
	//CheckBoxのイベントハンドラ
	const handleCheckboxChange = (index, newCheckedValue) => {
		const updatedIsChecked = [...isCopyChecked];
		updatedIsChecked[index] = newCheckedValue;
		setIsCopyChecked(updatedIsChecked);
	};

	//Noticeのインデックス保持
	const [noticeClickedIndex, setNoticeClickedIndex] = useState(null);
	//貼付け中のフラグ保持
	const [isPastWait, setIsPastWait] = useState(false);

	//レンダリング
	return (
		<>
			<InspectorControls group="settings">
				<PanelBody title={__("Content Settings", "query-blocks")}>
					<TextControl
						label={__("Pickup ID", "query-blocks")}
						value={pickupId}
						onChange={(value) => setAttributes({ pickupId: value })}
					/>
					<ArchiveSelectControl
						selectedSlug={selectedSlug}
						label={__("Select Post Type", "query-blocks")}
						homeUrl={itmar_option.home_url}
						onChange={(postInfo) => {
							if (postInfo) {
								setAttributes({
									selectedSlug: postInfo.slug,
									selectedRest: postInfo.rest_base,
								});
							}
						}}
					/>

					<SelectControl
						label={__("Select Query Type", "query-blocks")}
						value={pickupQuery}
						options={[
							{ label: __("Nomal", "query-blocks"), value: "nomal" },
							{ label: __("Popular", "query-blocks"), value: "popular" },
						]}
						onChange={(changeOption) => {
							setAttributes({ pickupQuery: changeOption });
						}}
					/>

					{pickupQuery === "nomal" && (
						<>
							<SelectControl
								label={__("Order By", "query-blocks")}
								value={orderBy ?? ""}
								options={[
									{ label: __("Date (default)", "query-blocks"), value: "" },
									{ label: __("Order (Page Attributes)", "query-blocks"), value: "menu_order" },
									{ label: __("Title", "query-blocks"), value: "title" },
									{ label: __("Random", "query-blocks"), value: "rand" },
								]}
								help={
									orderBy === "menu_order"
										? __(
												"Uses the \"Order\" number in each post's Page Attributes. The post type needs the Page Attributes support. Posts with 0 (not set) come last, and posts with the same number are sorted by newest date.",
												"query-blocks",
											)
										: ""
								}
								onChange={(val: string) =>
									setAttributes({
										orderBy: val || undefined,
										order: val ? order : undefined,
									})
								}
							/>
							{orderBy && orderBy !== "rand" && (
								<SelectControl
									label={__("Order Direction", "query-blocks")}
									value={order ?? (orderBy === "menu_order" || orderBy === "title" ? "asc" : "desc")}
									options={[
										{ label: __("Ascending", "query-blocks"), value: "asc" },
										{ label: __("Descending", "query-blocks"), value: "desc" },
									]}
									onChange={(val: string) => setAttributes({ order: val })}
								/>
							)}
						</>
					)}

					<div className="itmar_title_type">
						<RadioControl
							label={__("Pickup Post Type", "query-blocks")}
							selected={pickupType}
							options={[
								{ label: __("Muluti Post", "query-blocks"), value: "multi" },
								{ label: __("Single Post", "query-blocks"), value: "single" },
							]}
							onChange={(changeOption) =>
								setAttributes({ pickupType: changeOption })
							}
						/>
					</div>

					<PanelBody title={__("Choice Taxsonomy", "query-blocks")}>
						<div className="itmar_title_type">
							<RadioControl
								label={__(
									"The relationship between taxonomies",
									"query-blocks",
								)}
								selected={taxRelateType}
								options={[
									{ label: "AND", value: "AND" },
									{ label: "OR", value: "OR" },
								]}
								onChange={(changeOption) =>
									setAttributes({ taxRelateType: changeOption })
								}
							/>
						</div>
						<TermChoiceControl
							type="taxonomy"
							selectedSlug={selectedSlug}
							choiceItems={choiceTerms}
							dispTaxonomies={dispTaxonomies}
							onChange={(newChoiceTerms) => {
								setAttributes({ choiceTerms: newChoiceTerms });
							}}
							onSetDispTax={(newChoiceTerms) => {
								setAttributes({ dispTaxonomies: newChoiceTerms });
							}}
						/>
					</PanelBody>

					<PanelBody title={__("Choice Field", "query-blocks")}>
						<FieldChoiceControl
							type="field"
							selectedSlug={selectedRest}
							choiceItems={choiceFields}
							blockMap={blockMap}
							textDomain="query-blocks"
							onChange={(newChoiceFields) => {
								//選択されたフィールド名の配列を登録
								setAttributes({ choiceFields: newChoiceFields });
							}}
							onBlockMapChange={(newBlockMap) => {
								setAttributes({ blockMap: newBlockMap });
							}}
						/>
					</PanelBody>
					{pickupType === "multi" && (
						<PanelRow className="itmar_post_blocks_pannel">
							<RangeControl
								value={numberOfItems}
								label={__("Display Num", "query-blocks")}
								max={30}
								min={1}
								onChange={(val) => setAttributes({ numberOfItems: val })}
							/>
						</PanelRow>
					)}
					{pickupType === "multi" && (
						<ToggleControl
							label={__("Link scroll to slider", "query-blocks")}
							checked={!!scrollLink}
							onChange={(val) => setAttributes({ scrollLink: val })}
							help={__(
								"When an item passes the center of the screen, the slider in the same section switches to the slide with the same order. Use the same post type, query and order for both.",
								"query-blocks",
							)}
						/>
					)}
				</PanelBody>
			</InspectorControls>
			<InspectorControls group="styles">
				{!isInSlideMv && pickupType === "multi" && (
					<PanelBody title={__("Card Layout", "query-blocks")}>
						<SelectControl
							label={__("Layout pattern", "query-blocks")}
							value={cardLayout || "styles4"}
							options={[
								{
									label: __("4 styles (by image shape)", "query-blocks"),
									value: "styles4",
								},
								{
									label: __("One design, vertical list", "query-blocks"),
									value: "single",
								},
								{
									label: __("One design, cards in a row", "query-blocks"),
									value: "row",
								},
							]}
							help={
								cardLayout === "row"
									? __(
											"Every post uses the same card design. The cards are laid out side by side on the front end; the editor shows one card.",
											"query-blocks",
									  )
									: cardLayout === "single"
									? __(
											"Every post uses the same card design, one below another.",
											"query-blocks",
									  )
									: __(
											"The card design is chosen from 4 styles by the image's shape and the item number.",
											"query-blocks",
									  )
							}
							onChange={(val: string) => setAttributes({ cardLayout: val })}
						/>
						<ToggleControl
							label={__("Show item number", "query-blocks")}
							checked={!!showRank}
							onChange={(val) => setAttributes({ showRank: val })}
							help={__(
								"Shows 1, 2, 3... in the top-left corner of the element with the class \"unit_image\" in each card. The color follows the theme's accent color.",
								"query-blocks",
							)}
						/>
						{showRank && (
							<SelectControl
								label={__("Number shape", "query-blocks")}
								value={rankShape || "triangle"}
								options={[
									{ label: __("Triangle", "query-blocks"), value: "triangle" },
									{ label: __("Square", "query-blocks"), value: "square" },
								]}
								onChange={(val: string) => setAttributes({ rankShape: val })}
							/>
						)}
						{cardLayout === "row" && (
							<>
								{/* エディターのプレビュー幅に合わせて、どちらか一方だけを出す */}
								{!isMobile ? (
									<RangeControl
										label={__("Columns (DeskTop)", "query-blocks")}
										value={cardColumns}
										min={1}
										max={6}
										onChange={(val) => setAttributes({ cardColumns: val })}
									/>
								) : (
									<RangeControl
										label={__("Columns (Mobile)", "query-blocks")}
										value={cardColumnsMobile}
										min={1}
										max={3}
										onChange={(val) => setAttributes({ cardColumnsMobile: val })}
									/>
								)}
								<TextControl
									label={__("Gap between cards", "query-blocks")}
									value={cardGap}
									help={__("Example: 24px, 2rem", "query-blocks")}
									onChange={(val: string) =>
										setAttributes({ cardGap: val || "24px" })
									}
								/>
								<SelectControl
									label={__("Last row alignment", "query-blocks")}
									value={cardAlign || "center"}
									options={[
										{ label: __("Left", "query-blocks"), value: "left" },
										{ label: __("Center", "query-blocks"), value: "center" },
										{ label: __("Right", "query-blocks"), value: "right" },
									]}
									help={__(
										"How the cards in the last row, which has fewer than the set columns, are aligned.",
										"query-blocks",
									)}
									onChange={(val: string) => setAttributes({ cardAlign: val })}
								/>
							</>
						)}
					</PanelBody>
				)}
				{!isInSlideMv && pickupType === "multi" && showRank && (
					<PanelColorGradientSettings
						title={__("Item Number Color", "query-blocks")}
						initialOpen={false}
						settings={[1, 2, 3].map((n) => ({
							colorValue: attributes[`rankColor${n}`] || undefined,
							label: sprintf(__("No. %d background", "query-blocks"), n),
							onColorChange: (c) => setAttributes({ [`rankColor${n}`]: c || "" }),
						}))}
					/>
				)}
				{!oneDesign && (
				<PanelBody title={__("Unit Style Copy&Past", "query-blocks")}>
					<div className="itmar_post_block_notice">
						{blocksAttributesArray.map((styleObj, index) => {
							const copyBtn = {
								label: __("Copy", "query-blocks"),
								onClick: () => {
									//CopyがクリックされたNoticeの順番を記録
									setNoticeClickedIndex(index);
								},
							};
							const pastBtn = {
								label: isPastWait ? (
									<img
										src={`${itmar_option.plugin_url}/assets/past-wait.gif`}
										alt={__("wait", "query-blocks")}
										style={{ width: "36px", height: "36px" }} // サイズ調整
									/>
								) : (
									__("Paste", "query-blocks")
								),
								onClick: () => {
									//貼付け中フラグをオン
									setIsPastWait(true);

									//記録された順番の書式をコピー
									if (noticeClickedIndex !== null) {
										//blocksAttributesArrayのクローンを作成
										const updatedBlocksAttributes = [...blocksAttributesArray];
										//ペースト対象配列にチェックが入った順番のものにペースト

										const newInnerBlocks =
											parentBlock.name === "itmar/slide-mv"
												? [...parentBlock.innerBlocks]
												: [...innerBlocks];

										isCopyChecked.forEach((checked, index) => {
											if (checked) {
												const replaceBlock = createBlockTree(
													blocksAttributesArray[noticeClickedIndex],
												);
												newInnerBlocks[index] = replaceBlock;
												//ブロック属性に格納した配列の要素を入れ替える
												updatedBlocksAttributes[index] =
													blocksAttributesArray[noticeClickedIndex];
											}
										});
										//元のブロックと入れ替え
										const insert_id =
											parentBlock?.name === "itmar/slide-mv"
												? parentId
												: clientId;
										replaceInnerBlocks(insert_id, newInnerBlocks, false);

										//属性を変更
										setAttributes({
											blocksAttributesArray: updatedBlocksAttributes,
										});

										//貼付け中フラグをオフ
										setIsPastWait(false);
										setNoticeClickedIndex(null); //保持を解除
										//ペースト対象配列の初期化
										setIsCopyChecked(
											Array(blocksAttributesArray.length).fill(false),
										);
									}
								},
							};
							const actions =
								noticeClickedIndex === index ? [pastBtn] : [copyBtn];
							const checkInfo = __(
								"Check the unit to which you want to paste and press the Paste button.",
								"query-blocks",
							);
							const checkContent =
								noticeClickedIndex != index ? (
									<CheckboxControl
										label={__("Paste to", "query-blocks")}
										checked={isCopyChecked[index]}
										onChange={(newVal) => {
											handleCheckboxChange(index, newVal);
										}}
									/>
								) : (
									<p>{checkInfo}</p>
								);

							return (
								<div className="style_unit">
									<Notice
										key={index}
										actions={actions}
										status={
											noticeClickedIndex === index ? "success" : "default"
										}
										isDismissible={false}
									>
										<div>
											<p>{`Unit ${index + 1} Style`}</p>
											<p>
												{parentBlock?.name !== "itmar/slide-mv"
													? style_disp[index]
													: ""}
											</p>
										</div>
									</Notice>
									<div className="past_state">{checkContent}</div>
								</div>
							);
						})}
					</div>
				</PanelBody>
				)}
			</InspectorControls>

			{/* 親ブロックがitmar/slide-mvのときはレンダリングしない */}
			{(!parentBlock || parentBlock.name !== "itmar/slide-mv") && (
				<div className="outer_frame">
					{forbiddenBlocks.length > 0 && (
						<Notice status="error" isDismissible={false}>
							{sprintf(
								/* translators: %s: block titles */
								__(
									"%s cannot be placed here. The contents of this block are the template for one post and are repeated for each post. Please move it outside this block.",
									"query-blocks",
								),
								forbiddenBlocks.join(" / "),
							)}
						</Notice>
					)}
					<div className="edit_area">
						<div
							{...innerBlocksProps}
							{...(isRowPreview
								? {
										"data-card_layout": "row",
				...(cardAlign === "left" || cardAlign === "right"
					? { "data-card_align": cardAlign }
					: {}),
										style: {
											...innerBlocksProps.style,
											"--pickup-cols": cardColumns || 3,
											"--pickup-cols-sp": cardColumnsMobile || 1,
											"--pickup-gap": cardGap || "24px",
										},
									}
								: {})}
						>
							{innerBlocksProps.children}
							{isRowPreview &&
								Array.from({
									length: Math.max(0, Math.min((numberOfItems || 6) - 1, 11)),
								}).map((_, i) => (
									<div key={`ghost-${i}`} className="itmar_card_ghost" aria-hidden="true">
										{i + 2}
									</div>
								))}
						</div>
					</div>
				</div>
			)}
		</>
	);
}
