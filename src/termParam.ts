/**
 * URL の `?terms={"タクソノミー":"値"}` を、画面表示用のターム情報に変換する。
 *
 * 値は、ターム ID（"43" や 43）でも、スラッグ（"block-design"）でも、コンマ区切りの複数でもよい。
 * サーバー側（itmar-rest-api/v1/search）の絞り込みと同じ考え方で、数値は ID、数値でなければスラッグとして扱う。
 * スラッグは移植先でも変わらないので、メニューのリンクなどにはスラッグを使う。
 */

export interface ParamTerm {
	id: number;
	slug: string;
	name: string;
}

export interface ParamTaxonomy {
	/** タクソノミーのスラッグ */
	value: string;
	terms: ParamTerm[];
	[key: string]: unknown;
}

export interface ParamSelectedTerm {
	taxonomy: string;
	term: ParamTerm;
}

const isNumeric = (v: unknown): boolean =>
	(typeof v === "number" && Number.isFinite(v)) ||
	(typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)));

export const paramToObject = (
	prm: Record<string, unknown> | null | undefined,
	taxArray: ParamTaxonomy[] | null | undefined,
): ParamSelectedTerm[] => {
	if (!prm || !taxArray) return [];

	return Object.entries(prm)
		.filter(([key]) => key !== "tax_relation") // 不要なキーを除外
		.flatMap(([key, value]) => {
			// "1,2" / 1 / ["a","b"] など、混在しても受け取る
			const values: unknown[] = Array.isArray(value)
				? value
				: typeof value === "string"
				? value.split(",").map((v) => v.trim())
				: [value];

			return values.flatMap((val) =>
				taxArray.flatMap((tax) =>
					tax.terms
						.filter((term) =>
							isNumeric(val)
								? // 数値は ID（従来どおり、どのタクソノミーからでも探す）
								  term.id === Number(val)
								: // 数値でなければスラッグ。同じスラッグが別のタクソノミーにもあり得るので、キーのタクソノミーの中だけで探す
								  tax.value === key && term.slug === String(val),
						)
						.map((term) => ({
							taxonomy: tax.value,
							term: { id: term.id, slug: term.slug, name: term.name },
						})),
				),
			);
		});
};
