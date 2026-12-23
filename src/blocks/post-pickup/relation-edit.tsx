/**
 * Slide MV の中の Pickup Posts（親の投稿の「投稿オブジェクト」フィールドを使うとき）。
 *
 * 自分では記事を検索せず、外側の Pickup Posts のカードの投稿が持つ記事を使う。
 * ここで選んだ項目のブロックを、スライドのひな型（最初の Design Group）に置く。
 * ブロックには sp_rel_〇〇 のクラスを付ける（外側の sp_field_〇〇 と区別する）。
 */
import { __, sprintf } from "@wordpress/i18n";
import { useEffect, useState } from "@wordpress/element";
import { useDispatch, useSelect } from "@wordpress/data";
import { InspectorControls, useBlockProps } from "@wordpress/block-editor";
import {
	Notice,
	PanelBody,
	SelectControl,
	ToggleControl,
} from "@wordpress/components";
import { createBlock } from "@wordpress/blocks";
import apiFetch from "@wordpress/api-fetch";
import { FieldChoiceControl } from "itmar-block-packages";

const PREFIX = "sp_rel_";

//項目ごとの、はじめのブロック
const DEFAULT_BLOCKS: Record<string, string> = {
	content: "core/paragraph",
	excerpt: "core/paragraph",
	featured_media: "core/image",
	link: "itmar/design-button",
};

type Target = {
	slug: string;
	rest_base: string;
	taxonomies: { slug: string; name: string }[];
};

const flatten = (blocks: any[]): any[] =>
	blocks.flatMap((block) => [block, ...flatten(block.innerBlocks || [])]);

const classList = (block: any): string[] =>
	String(block.attributes?.className || "")
		.split(" ")
		.filter(Boolean);

const keyOf = (block: any): string | undefined =>
	classList(block)
		.find((name) => name.startsWith(PREFIX))
		?.slice(PREFIX.length);

//サンプル画像だけのスライド（記事を割り当てる前の見本）
const isSampleImage = (block: any) =>
	block.name === "core/image" &&
	!keyOf(block) &&
	String(block.attributes?.url || "").includes("slide_sample");

const createFieldBlock = (key: string, name: string, label: string) => {
	const className = `${PREFIX}${key}`;
	const pluginUrl = (window as any).query_blocks?.plugin_url || "";
	switch (name) {
		case "core/paragraph":
			return createBlock(name, {
				className: `itmar_ex_block ${className}`,
				content: `[${label}]`,
			});
		case "core/image":
		case "core/video":
			return createBlock(name, {
				className: `itmar_ex_block ${className}`,
				...(name === "core/image"
					? { url: `${pluginUrl}/assets/image/main_sample.png` }
					: {}),
			});
		case "itmar/design-button":
			return createBlock(name, { className });
		default:
			return createBlock(name, { className, headingContent: `[${label}]` });
	}
};

export default function RelationEdit({
	attributes,
	setAttributes,
	clientId,
	field,
}) {
	const { choiceFields, blockMap, relationField, orderBy, order } = attributes;
	const blockProps = useBlockProps();
	const { insertBlock, removeBlock, removeBlocks, replaceBlock, updateBlockAttributes } =
		useDispatch("core/block-editor") as any;

	//Slide MV と、ひな型（最初の Design Group）
	const slideMv = useSelect(
		(select) => {
			const store = select("core/block-editor") as any;
			const parents = store.getBlockParents(clientId);
			return store.getBlock(parents[parents.length - 1]);
		},
		[clientId],
	);
	const slides = (slideMv?.innerBlocks || []).filter(
		(block) => block.name === "itmar/design-group",
	);
	const template = slides[0];
	//エディターでは記事が決まらないので、PC の同時表示枚数 + 2 枚になるように見本の枠を並べる
	//（編集画面の幅が狭くても、枚数は変えない）
	const info = slideMv?.attributes?.slideInfo || {};
	const perView = Math.ceil(Number(info.defaultPerView) || 1);
	const placeholders = template ? Math.max(0, perView + 2 - slides.length) : 0;
	const placed = flatten(template?.innerBlocks || []).filter(keyOf);
	const placedKeys: string[] = placed.map(keyOf) as string[];

	//保存した HTML で、公開画面がこのブロックを区別できるようにする
	useEffect(() => {
		if (relationField !== field) setAttributes({ relationField: field });
	}, [field, relationField]);

	//フィールドの設定から、記事の投稿タイプを調べる
	const [target, setTarget] = useState<Target | null>(null);
	const [error, setError] = useState("");
	useEffect(() => {
		let cancelled = false;
		setTarget(null);
		setError("");
		apiFetch<Target>({
			path: `/itmar-rest-api/v1/relation-field?name=${encodeURIComponent(field)}`,
		})
			.then((result) => !cancelled && setTarget(result))
			.catch((e: any) => !cancelled && setError(e.message));
		return () => {
			cancelled = true;
		};
	}, [field]);

	const blockNameFor = (key: string) =>
		(key === "content" ? DEFAULT_BLOCKS.content : undefined) ||
		placed.find((block) => keyOf(block) === key)?.name ||
		blockMap?.[key] ||
		DEFAULT_BLOCKS[key] ||
		"itmar/design-title";

	const labelOf = (key: string) => key.replace(/^(acf_|meta_|tax_)/, "");

	const addField = (key: string) => {
		if (!template || placedKeys.includes(key)) return;
		//見本の画像は、最初の項目を置くときに片付ける
		if (!placedKeys.length) {
			const samples = flatten(template.innerBlocks).filter(isSampleImage);
			const extras = slides
				.slice(1)
				.filter(
					(slide) =>
						slide.innerBlocks.length &&
						slide.innerBlocks.every(isSampleImage),
				);
			const ids = [...samples, ...extras].map((block) => block.clientId);
			if (ids.length) removeBlocks(ids, false);
			//見本は画像1枚だけなので横並び。項目を重ねて置けるように、縦並びにする
			if (template.innerBlocks.every(isSampleImage)) {
				const { default_val, mobile_val } = template.attributes;
				updateBlockAttributes(template.clientId, {
					default_val: { ...default_val, direction: "vertical" },
					mobile_val: { ...mobile_val, direction: "vertical" },
				});
			}
		}
		insertBlock(
			createFieldBlock(key, blockNameFor(key), labelOf(key)),
			undefined,
			template.clientId,
			false,
		);
	};
	const removeField = (key: string) => {
		placed
			.filter((block) => keyOf(block) === key)
			.forEach((block) => removeBlock(block.clientId, false));
	};
	const changeBlock = (key: string, name: string) => {
		if (!name || key === "content") return;
		setAttributes({ blockMap: { ...blockMap, [key]: name } });
		placed
			.filter((block) => keyOf(block) === key && block.name !== name)
			.forEach((block) =>
				replaceBlock(block.clientId, createFieldBlock(key, name, labelOf(key))),
			);
	};

	const isPostField = (key: string) =>
		/^(title|content|date|excerpt|featured_media|link)$|^(acf_|meta_)/.test(key);
	const passed = placedKeys.filter(isPostField);

	return (
		<>
			<InspectorControls group="settings">
				<PanelBody title={__("Choice Field", "query-blocks")}>
					<p>
						{__(
							"Choose what each slide shows. The blocks are placed in the first Design Group of this slider.",
							"query-blocks",
						)}
					</p>
					{!template && (
						<Notice status="warning" isDismissible={false}>
							{__("Add a Design Group to this slider first.", "query-blocks")}
						</Notice>
					)}
					{error && (
						<Notice status="error" isDismissible={false}>
							{error}
						</Notice>
					)}
					{template && target && (
						<FieldChoiceControl
							type="field"
							selectedSlug={target.rest_base}
							choiceItems={passed}
							blockMap={{
								...DEFAULT_BLOCKS,
								...blockMap,
								content: DEFAULT_BLOCKS.content,
								...Object.fromEntries(
									placed.map((block) => [keyOf(block), block.name]),
								),
							}}
							dispTaxonomies={[]}
							textDomain="query-blocks"
							onChange={(next: string[]) => {
								next.filter((key) => !passed.includes(key)).forEach(addField);
								passed.filter((key) => !next.includes(key)).forEach(removeField);
							}}
							onBlockMapChange={(map: Record<string, string>) => {
								Object.keys(map)
									.filter((key) => map[key] !== blockNameFor(key))
									.forEach((key) => changeBlock(key, map[key]));
							}}
							onSetDispTax={() => {}}
						/>
					)}
				</PanelBody>
				<PanelBody title={__("Order", "query-blocks")} initialOpen={false}>
					<SelectControl
						label={__("Order By", "query-blocks")}
						value={orderBy ?? ""}
						options={[
							{ label: __("Selected order (default)", "query-blocks"), value: "" },
							{ label: __("Date", "query-blocks"), value: "date" },
							{ label: __("Order (Page Attributes)", "query-blocks"), value: "menu_order" },
							{ label: __("Title", "query-blocks"), value: "title" },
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
					{orderBy && (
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
				</PanelBody>
				{template && target && target.taxonomies.length > 0 && (
					<PanelBody title={__("Taxonomy", "query-blocks")}>
						{target.taxonomies.map((tax) => (
							<ToggleControl
								key={tax.slug}
								label={tax.name}
								checked={placedKeys.includes(`tax_${tax.slug}`)}
								onChange={(checked) =>
									checked
										? addField(`tax_${tax.slug}`)
										: removeField(`tax_${tax.slug}`)
								}
							/>
						))}
					</PanelBody>
				)}
			</InspectorControls>
			{/* 設定だけを持つブロックなので、自身は表示しない */}
			<div {...blockProps} style={{ display: "none" }} />
			{/* 見本の枠（保存されない） */}
			{Array.from({ length: placeholders }, (_, i) => (
				<div key={i} className="swiper-slide itmar-rel-placeholder">
					<div>
						{sprintf(
							/* translators: %d: slide number */
							__("Slide %d", "query-blocks"),
							slides.length + i + 1,
						)}
						<small>
							{__("Each post is shown with the design of the first slide.", "query-blocks")}
						</small>
					</div>
				</div>
			))}
		</>
	);
}
