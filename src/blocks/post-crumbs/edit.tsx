import { __ } from "@wordpress/i18n";
import "./editor.scss";
import PostTypeNameLangControls from "./PostTypeNameLangControls";

import {
	useBlockProps,
	useInnerBlocksProps,
	InspectorControls,
} from "@wordpress/block-editor";
import { PanelBody, SelectControl, TextControl } from "@wordpress/components";

import { useEffect, useState, useMemo } from "@wordpress/element";
import { useSelect, useDispatch } from "@wordpress/data";
import { createBlock } from "@wordpress/blocks";

import {
	useBlockAttributeChanges,
	restFetchData,
	termToDispObj,
} from "itmar-block-packages";

/*
 * 連携先（pickup）の探索。
 * テンプレートパーツの中身は別エンティティの「制御された内部ブロック」なので、
 * getBlocks() の再帰では出てこない（テンプレートを開くと見つからなくなる）。
 * getBlocksByName はエディタ全体から名前で探すのでパーツの中まで届く。
 * 配列の参照を安定させるため、引数の配列はモジュール定数にしておく。
 */
const PICKUP_BLOCK_NAMES = ["itmar/pickup-posts", "itmar/product-block"];

//ネストしたブロックを平坦化
const flattenBlocks = (blocks) => {
	return blocks.reduce((acc, block) => {
		acc.push(block);
		if (block.innerBlocks && block.innerBlocks.length > 0) {
			acc.push(...flattenBlocks(block.innerBlocks));
		}
		return acc;
	}, []);
};

export default function Edit({ attributes, setAttributes, clientId }) {
	const {
		selectedBlockId,
		groupBlockAttributes,
		crumbBlockAttributes,
		stickyPos,
		postTypeNameLang,
		stickyOffset,
		stickyOffsetMobile,
	} = attributes;
	// ブロック操作関数を取得
	const { replaceInnerBlocks } = useDispatch("core/block-editor");

	//インナーブロックのひな型を用意
	const TEMPLATE = [];
	const blockProps = useBlockProps(
		stickyPos
			? {
					className: `is-sticky is-sticky-${stickyPos}`,
					style: {
						"--crumbs-sticky-offset": stickyOffset || "0px",
						...(stickyOffsetMobile
							? { "--crumbs-sticky-offset-sp": stickyOffsetMobile }
							: {}),
					},
			  }
			: {},
	);
	const innerBlocksProps = useInnerBlocksProps(blockProps, {
		allowedBlocks: ["itmar/design-group", "itmar/design-title"],
		template: TEMPLATE,
		templateLock: false,
	});

	//エディタ内ブロックの取得
	const { pickupIdsJoined, pickup, innerBlocks } = useSelect(
		(select) => {
			const store = select("core/block-editor");
			const ids = store.getBlocksByName(PICKUP_BLOCK_NAMES);
			const pickupId = (id) => store.getBlock(id)?.attributes?.pickupId ?? "";
			const targetId = ids.find((id) => pickupId(id) === selectedBlockId);
			return {
				//文字列で返して、ストアが変わるたびの再描画を避ける
				pickupIdsJoined: ids.map(pickupId).join("\n"),
				pickup: targetId ? store.getBlock(targetId) : null,
				innerBlocks: store.getBlocks(clientId),
			};
		},
		[clientId, selectedBlockId],
	);
	//連携先の候補（インスペクターの選択肢に使う）
	const pickupIdOptions = useMemo(
		() => (pickupIdsJoined ? pickupIdsJoined.split("\n") : []),
		[pickupIdsJoined],
	);

	//ブロックの作成関数
	const blockArrayAdd = (headingContent) => {
		//Design Titleの属性
		const newBlockAttributes = {
			...crumbBlockAttributes,
			className: crumbBlockAttributes.className
				? crumbBlockAttributes.className
				: "itmar_design_crumbs is-style-sub_copy",
			headingContent: headingContent,
		};

		const crumbBlock = createBlock("itmar/design-title", newBlockAttributes);

		return crumbBlock;
	};

	//他のブロックに属性の変更を適用
	useBlockAttributeChanges(
		clientId,
		"itmar/design-title",
		"itmar_design_crumbs",
		{ headingContent: "" },
	);

	useEffect(() => {
		if (innerBlocks[0] && innerBlocks[0].innerBlocks.length > 0) {
			//グループブロックの属性を記録
			setAttributes({ groupBlockAttributes: innerBlocks[0].attributes });
			//タイトル属性を記録
			const crumbBlock = innerBlocks[0].innerBlocks.find((block) =>
				block.attributes.className.includes("itmar_design_crumbs"),
			);
			setAttributes({ crumbBlockAttributes: crumbBlock.attributes });
		}
	}, [innerBlocks[0], innerBlocks[0]?.innerBlocks]);

	//フィルター情報を取得したらインナーブロックにdesign-titleを詰め込む
	useEffect(() => {
		if (pickup) {
			const {
				pickupType,
				selectedSlug,
				searchWord,
				choicePeriod,
				choiceTerms,
				categoryArray,
				taxRelateType,
			} = pickup.attributes;

			//投稿タイプの名前取得のためのエンドポイント
			const endPath = `/wp/v2/types/${selectedSlug}`;
			//インナーブロックの配列
			const crumbArray = [];

			if (selectedSlug) {
				restFetchData(endPath).then((data) => {
					//ポストタイプ名
					crumbArray.push(blockArrayAdd(data.name));
					setAttributes({ postTypeName: data.name }); //表示するポスト名を格納
					//検索ワード
					if (searchWord) {
						crumbArray.push(blockArrayAdd(`"${searchWord}"`));
					}
					//期間
					if (choicePeriod) {
						crumbArray.push(blockArrayAdd(choicePeriod));
					}
					//ターム
					if (choiceTerms.length > 0) {
						const dispObj = termToDispObj(choiceTerms, " || ");
						const dispString = Object.values(dispObj).join(
							` ${taxRelateType} `,
						);
						crumbArray.push(blockArrayAdd(dispString));
					}
					//タイトル
					if (pickupType === "single") {
						crumbArray.push(
							//blockArrayAdd(pickup.attributes.posts[0]?.title.rendered),
							blockArrayAdd("[title]"),
						);
					}
					//Design Groupに入れてレンダリング
					const crumbBlock = createBlock(
						"itmar/design-group",
						groupBlockAttributes, //既にグループがある場合はその属性を引き継ぐ
						crumbArray,
					);
					//インナーブロックの入れ替え
					replaceInnerBlocks(clientId, [crumbBlock], false);
				});
			} else {
				const disp_name = __("Product", "query-blocks");

				crumbArray.push(blockArrayAdd(disp_name));
				setAttributes({ postTypeName: disp_name });
				//Design Groupに入れてレンダリング
				const crumbBlock = createBlock(
					"itmar/design-group",
					groupBlockAttributes, //既にグループがある場合はその属性を引き継ぐ
					crumbArray,
				);
				//インナーブロックの入れ替え
				replaceInnerBlocks(clientId, [crumbBlock], false);
			}
			//検索ワード
		}
	}, [pickup?.attributes]); //ターゲットのpickup-blockが更新された

	return (
		<>
			<InspectorControls group="settings">
				<PanelBody
					title={__("Linked Post Block", "query-blocks")}
					initialOpen={true}
					className="form_setteing_ctrl"
				>
					<SelectControl
						label={__("Select Pickup Posts Block", "query-blocks")}
						value={selectedBlockId}
						options={[
							{ label: __("Select a block", "query-blocks"), value: "" },
							...pickupIdOptions.map((id) => ({
								label: id,
								value: id,
							})),
						]}
						onChange={(changeOption) => {
							setAttributes({ selectedBlockId: changeOption });
						}}
					/>
					<SelectControl
						label={__("Stick on scroll", "query-blocks")}
						value={stickyPos || ""}
						options={[
							{ label: __("Off", "query-blocks"), value: "" },
							{ label: __("Stick to top", "query-blocks"), value: "top" },
							{ label: __("Stick to bottom", "query-blocks"), value: "bottom" },
						]}
						help={__(
							"Keeps the breadcrumbs in view while the page scrolls, within its parent block.",
							"query-blocks",
						)}
						onChange={(val: string) => setAttributes({ stickyPos: val })}
					/>
					{stickyPos && (
						<TextControl
							label={__("Distance from the edge", "query-blocks")}
							value={stickyOffset}
							help={__("Example: 0px, 80px (leave room for a fixed header)", "query-blocks")}
							onChange={(val: string) =>
								setAttributes({ stickyOffset: val || "0px" })
							}
						/>
					)}
					{stickyPos && (
						<TextControl
							label={__("Distance from the edge (Mobile)", "query-blocks")}
							value={stickyOffsetMobile}
							help={__("Leave empty to use the same distance as the desktop.", "query-blocks")}
							onChange={(val: string) =>
								setAttributes({ stickyOffsetMobile: val })
							}
						/>
					)}
					<PostTypeNameLangControls
						value={postTypeNameLang}
						onChange={(val) => setAttributes({ postTypeNameLang: val })}
					/>
				</PanelBody>
			</InspectorControls>

			<div {...blockProps}>
				<div {...innerBlocksProps}></div>
			</div>
		</>
	);
}
