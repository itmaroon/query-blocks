import { useBlockProps } from "@wordpress/block-editor";

export default function save({ attributes }) {
	const {
		selectedBlockId,
		postTypeName,
		postTypeNameLang,
		stickyPos,
		stickyOffset,
		stickyOffsetMobile,
		groupBlockAttributes,
		crumbBlockAttributes,
	} = attributes;

	return (
		<div
			{...useBlockProps.save(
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
			)}
		>
			<div
				id={`crumbs_${selectedBlockId}`}
				data-post_name={postTypeName}
				data-post_name_lang={
					postTypeNameLang && Object.keys(postTypeNameLang).length
						? JSON.stringify(postTypeNameLang)
						: undefined
				}
				data-group_attributes={JSON.stringify(groupBlockAttributes)}
				data-crumb_attributes={JSON.stringify(crumbBlockAttributes)}
			/>
		</div>
	);
}
