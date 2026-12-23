const defaultConfig = require("@wordpress/scripts/config/webpack.config");

/**
 * ブロック（src/blocks 以下の block.json から自動検出）に加えて、
 * 投稿の編集画面に「順序」欄を出すスクリプトをビルドする。出力は build/page-order/index.js。
 */
module.exports = {
	...defaultConfig,
	entry: async () => {
		const blockEntries = await defaultConfig.entry();
		return {
			...blockEntries,
			"page-order/index": "./src/page-order/index.tsx",
		};
	},
};
