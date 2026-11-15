import { __, sprintf } from "@wordpress/i18n";
import apiFetch from "@wordpress/api-fetch";
import { TextControl } from "@wordpress/components";
import { useEffect, useState } from "@wordpress/element";
import { DEFAULT_LANG } from "../../lang";

type LangOption = { value: string; label: string };

/** slug-translater の設定が読めないとき（プラグインがない）の言語 */
const FALLBACK_LANGS: LangOption[] = [
	{ value: "JP", label: "日本語" },
	{ value: "EN", label: "English" },
];

interface Props {
	value?: Record<string, string>;
	onChange: (value: Record<string, string> | undefined) => void;
}

/**
 * パンくずの先頭（投稿タイプの名前）を、既定の言語以外の言語ごとに入れる欄。
 * 既定の言語の名前は、これまでどおり、選んだ投稿タイプから自動で入る。
 * 空にした言語は取り除く（表示のときは、既定の言語の名前を使う）。
 */
export default function PostTypeNameLangControls({ value, onChange }: Props) {
	const [languages, setLanguages] = useState<LangOption[]>(FALLBACK_LANGS);

	useEffect(() => {
		let active = true;
		apiFetch({ path: "/slug-translater/v1/config" })
			.then((res) => {
				const data = res as { languages?: LangOption[] };
				if (active && Array.isArray(data.languages) && data.languages.length) {
					setLanguages(data.languages);
				}
			})
			.catch(() => {
				//プラグインがない、権限がない、など。JP と EN だけにする
			});
		return () => {
			active = false;
		};
	}, []);

	const current = value || {};
	const update = (lang: string, text: string) => {
		const next: Record<string, string> = { ...current, [lang]: text };
		if (!text.trim()) delete next[lang];
		onChange(Object.keys(next).length ? next : undefined);
	};

	return (
		<>
			{languages
				.filter((lang) => lang.value !== DEFAULT_LANG)
				.map((lang) => (
					<TextControl
						key={lang.value}
						label={sprintf(
							/* translators: %s: language name */
							__("Post type name (%s)", "query-blocks"),
							lang.label,
						)}
						value={current[lang.value] || ""}
						help={__(
							"Shown in this language. If empty, the default language name is used.",
							"query-blocks",
						)}
						onChange={(text: string) => update(lang.value, text)}
					/>
				))}
		</>
	);
}
