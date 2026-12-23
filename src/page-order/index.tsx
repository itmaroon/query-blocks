/**
 * 投稿の編集画面に「順序」欄を出す。
 *
 * 「ページ属性」を有効にした投稿タイプでも、階層のない投稿タイプでは、ブロックエディターに
 * 「順序」欄が出ない。Pickup Posts の並び順（Order (Page Attributes)）が使う menu_order を、
 * 編集画面から入力できるようにする。階層のある投稿タイプ（固定ページなど）は、
 * WordPress 標準の「ページ属性」に任せる。
 */
import { __ } from "@wordpress/i18n";
import { registerPlugin } from "@wordpress/plugins";
import { PluginDocumentSettingPanel } from "@wordpress/editor";
import { TextControl } from "@wordpress/components";
import { useSelect } from "@wordpress/data";
import { useEntityProp, store as coreStore } from "@wordpress/core-data";
import { store as editorStore } from "@wordpress/editor";

const PageOrderPanel = () => {
	const postType = useSelect(
		(select: any) => select(editorStore).getCurrentPostType(),
		[],
	);
	const typeObject = useSelect(
		(select: any) =>
			postType ? select(coreStore).getPostType(postType) : null,
		[postType],
	);
	const [menuOrder, setMenuOrder] = useEntityProp(
		"postType",
		postType,
		"menu_order",
	);

	if (!typeObject?.supports?.["page-attributes"] || typeObject.hierarchical) {
		return null;
	}

	return (
		<PluginDocumentSettingPanel
			name="itmar-page-order"
			title={__("Order", "query-blocks")}
		>
			<TextControl
				label={__("Order", "query-blocks")}
				type="number"
				value={String(menuOrder ?? 0)}
				onChange={(value: string) => setMenuOrder(parseInt(value, 10) || 0)}
				help={__(
					"Used when a block sorts posts by Order (Page Attributes). The smaller number comes first, and 0 (not set) comes last.",
					"query-blocks",
				)}
			/>
		</PluginDocumentSettingPanel>
	);
};

registerPlugin("itmar-page-order", { render: PageOrderPanel });
