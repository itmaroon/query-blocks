import { useBlockProps, InnerBlocks } from "@wordpress/block-editor";

export default function save({ attributes }) {
	const {
		pickupId,
		pickupType,
		pickupQuery,
		numberOfItems,
		searchFields,
		selectedSlug,
		selectedRest,
		taxRelateType,
		choiceFields,
		dispTaxonomies,
		blockMap,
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
	} = attributes;

	//投稿の中のスライダーに置いた設定用のブロックは、フィールド名だけを持つ
	if (attributes.relationField) {
		return (
			<div
				{...useBlockProps.save()}
				data-relation_field={attributes.relationField}
				{...(orderBy ? { "data-order_by": orderBy } : {})}
				{...(orderBy && order ? { "data-order": order } : {})}
			/>
		);
	}

	//1〜3位の番号の背景色（指定があるときだけ CSS 変数で渡す）
	const rankStyle = showRank
		? {
				...(rankColor1 ? { "--rank-color-1": rankColor1 } : {}),
				...(rankColor2 ? { "--rank-color-2": rankColor2 } : {}),
				...(rankColor3 ? { "--rank-color-3": rankColor3 } : {}),
		  }
		: {};

	//横並び（row）のときだけ、列数と間隔を CSS 変数で渡す（既定のときは何も出さない）
	const rowStyle =
		cardLayout === "row"
			? {
					"--pickup-cols": cardColumns,
					"--pickup-cols-sp": cardColumnsMobile,
					"--pickup-gap": cardGap,
			  }
			: undefined;

	return (
		<div
			{...useBlockProps.save({
				...(rowStyle || Object.keys(rankStyle).length
					? { style: { ...(rowStyle || {}), ...rankStyle } }
					: {}),
				...(showRank ? { className: `has-rank${rankShape === "square" ? " rank-square" : ""}` } : {}),
			})}
			data-pickup_id={pickupId}
			data-pickup_type={pickupType}
			data-pickup_query={pickupQuery}
			data-number_of_items={numberOfItems}
			data-selected_slug={selectedSlug}
			data-selected_rest={selectedRest}
			data-search_fields={JSON.stringify(searchFields)}
			data-disp_taxonomies={JSON.stringify(dispTaxonomies)}
			data-tax_relate_type={taxRelateType}
			data-choice_fields={JSON.stringify(choiceFields)}
			data-block_map={JSON.stringify(blockMap)}
			{...(cardLayout && cardLayout !== "styles4"
				? { "data-card_layout": cardLayout }
				: {})}
			{...(cardLayout === "row" &&
			(cardAlign === "left" || cardAlign === "right")
				? { "data-card_align": cardAlign }
				: {})}
			{...(scrollLink ? { "data-scroll_link": "true" } : {})}
			{...(orderBy ? { "data-order_by": orderBy } : {})}
			{...(orderBy && order ? { "data-order": order } : {})}
		>
			<div className="template_unit unit_hide">
				<InnerBlocks.Content />
			</div>
		</div>
	);
}
