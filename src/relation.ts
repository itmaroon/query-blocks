/**
 * 投稿オブジェクトのフィールドで選んだ記事（検索の結果の itmar_relation）を扱う。
 *
 * カードの中で使うクラス
 *   Slide MV に sp_field_acf_〇〇 … 選んだ記事の数だけ、最初のスライドを複製する
 *   スライドの中の sp_rel_〇〇    … その回の値（Slide MV の中の Pickup Posts で項目を選ぶと置かれる）
 * 〇〇は、通常の投稿と同じ項目（title / content / date / excerpt / featured_media / link / acf_〇〇 / tax_〇〇）
 */
export type RelationRecord = {
	itmar_relation: true;
	[key: string]: unknown;
};

export const isRelationList = (value: unknown): value is RelationRecord[] =>
	Array.isArray(value) && !!value[0]?.itmar_relation;

//prefix の付いたクラスを持つブロックの種類を、DOM から判断する
export const blockNameOf = (el: Element): string => {
	if (el.classList.contains("wp-block-itmar-design-title")) {
		return "itmar/design-title";
	}
	if (el.classList.contains("wp-block-itmar-design-button")) {
		return "itmar/design-button";
	}
	if (el.classList.contains("wp-block-image")) return "core/image";
	if (el.classList.contains("wp-block-video")) return "core/video";
	if (el.tagName === "P") return "core/paragraph";
	return "";
};
