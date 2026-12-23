import { renderVideoField } from "./videoField";
import apiFetch from "@wordpress/api-fetch";
import {
	isRelationList,
	blockNameOf,
	type RelationRecord,
} from "./relation";
import { __ } from "@wordpress/i18n";
import { format, getSettings } from "@wordpress/date";

import { displayFormated, MasonryControl } from "itmar-block-packages";

type AnyRecord = Record<string, any>;

type QueryValue =
	| string
	| number
	| boolean
	| null
	| undefined
	| string[]
	| number[];
type QueryParams = Record<string, QueryValue>;
type BlockMap = Record<string, string>;
type BlockSupportAttributes = AnyRecord & {
	className?: string;
	textColor?: string;
	backgroundColor?: string;
	borderColor?: string;
	gradient?: string;
	fontFamily?: string;
	fontSize?: string;
	style?: AnyRecord;
};

type Term = {
	id: number;
	slug?: string;
	name?: string;
};

type SelectedTerm = {
	taxonomy: string;
	term: Term;
};

type TaxonomyOption = {
	value: string;
	terms: Term[];
};

type MediaSize = {
	source_url: string;
	width: number;
	height?: number;
};

type MediaInfo = {
	id: number;
	source_url: string;
	alt_text?: string;
	media_details: {
		width: number;
		height: number;
		sizes: Record<string, MediaSize>;
	};
};

type ImageNode = {
	url: string;
	alt?: string;
	type?: string;
	field?: string;
};

type PickupPost = AnyRecord & {
	id?: number;
	link?: string;
	acf?: AnyRecord;
	meta?: AnyRecord;
	title?: { rendered?: string } | string;
	excerpt?: { rendered?: string } | string;
	content?: { rendered?: string } | string;
	featured_media?: number | MediaInfo;
};

type SearchResponse = {
	total?: number;
	posts?: PickupPost[];
};

type TaxTermObject = Record<string, string[]>;

type PickupQueryState = {
	termQueryObj?: SelectedTerm[];
	termParamObj?: QueryParams | null;
	periodQueryObj?: QueryParams;
	periodDisp?: string;
	searchKeyWord?: string;
};

//タームによるフィルタを格納する変数
let termQueryObj: SelectedTerm[] = []; //post-filterの入力値（ユーザー入力）
//エンコードしたURLパラメータを格納する変数
let termParamObj: QueryParams | null = null;

//期間のオブジェクトを格納する変数
let periodQueryObj: QueryParams = {};
let periodDisp = ""; //post-filterの入力値（ユーザー入力）
//キーワードを格納する変数
let searchKeyWord = "";
//URLパラメータを格納する変数
let setUrlParam = "";

const getBlockMapValue = (
	blockMap: BlockMap,
	fieldName: string,
): string | undefined => {
	//blockMapのキーが.で区切られている場合は、最後の.の後の文字列から
	for (const key in blockMap) {
		if (key.includes(".")) {
			const lastDotIndex = key.lastIndexOf(".");
			const keyFieldName = key.slice(lastDotIndex + 1);
			if (keyFieldName === fieldName) {
				return blockMap[key];
			}
		}
	}
	return blockMap[fieldName];
};

/**
 * 値のないフィールドの要素を取り除く。
 * 取り除いて中身がなくなったデザイングループ（動画のボタンと再生時間を入れた行など）は、余白だけが残らないよう、グループごと取り除く。
 */
const removeFieldElement = (el: Element) => {
	//Slide MV は、外側の器ごと取り除く（器が残ると、横並びの幅を分け合ってしまう）
	let target: Element = el.classList.contains("wp-block-itmar-slide-mv")
		? (el.closest(".itmar-slide-mv-style-root") ?? el)
		: el;
	for (;;) {
		const contents = target.parentElement;
		target.remove();
		//親が design-group の group_contents で、空になったなら、そのグループ（.itmar-wrap）ごと取り除く
		const group = contents?.classList.contains("group_contents")
			? contents.closest(".wp-block-itmar-design-group")
			: null;
		if (!contents || !group || contents.children.length > 0) break;
		target = group.parentElement?.classList.contains("itmar-wrap")
			? group.parentElement
			: group;
	}
};

//カスタムフィールドを検索する関数
const searchFieldObjects =(obj: unknown, fieldKey: string): unknown => {
	if (!obj || typeof obj !== "object") return null;

	const keys = fieldKey.split(".");
	let current: any = obj;

	for (const key of keys) {
		if (!current || typeof current !== "object" || !(key in current)) {
			return null;
		}

		current = current[key];
	}

	return current;
};

//RestAPIで投稿データを取得する関数
const getSearchRecordsFromAPI = async (
	query: QueryParams,
): Promise<SearchResponse | undefined> => {
	//表示言語（多言語プラグインが <html data-itmar-lang> で知らせる）の投稿に絞る
	const lang = document.documentElement.dataset.itmarLang;
	const queryString = new URLSearchParams({
		...(query as Record<string, string>),
		...(lang ? { lang } : {}),
	}).toString();

	try {
		const response = await fetch(
			`${itmar_option.home_url}/wp-json/itmar-rest-api/v1/search?${queryString}`,
		);
		const data = await response.json();

		return data;

		// データの処理
	} catch (error) {
		console.error("Failed to fetch posts:", error);
	}
};

//RestAPIでメディア情報を取得する関数
const getMediaInfoFromAPI = async (
	mediaId: string | number | MediaInfo,
): Promise<MediaInfo> => {
	if (typeof mediaId === "object") return mediaId;
	const path = `/wp/v2/media/${mediaId}`;
	const mediaInfo = await apiFetch({ path });
	return mediaInfo as MediaInfo;
};

/**
 * 差し込んだ本文（Markdown の目次やコードの色分けなど）を、各ブロックのスクリプトに知らせる。
 * 文書に入ったあとに呼ぶ。
 */
function notifyContentInjected() {
	document.dispatchEvent(new CustomEvent("itmar:content-injected"));
	(window as unknown as { PR?: { prettyPrint: () => void } }).PR?.prettyPrint();
}

export const toReactStyle = (style: unknown): AnyRecord | null => {
	if (!style || typeof style !== "object") return null;

	return Object.fromEntries(
		Object.entries(style as AnyRecord).map(([key, value]) => [
			key.startsWith("--")
				? key
				: key.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase()),
			value,
		]),
	);
};

const toCssValue = (value: unknown): unknown => {
	if (typeof value !== "string") return value;

	const presetMatch = value.match(/^var:preset\|([^|]+)\|(.+)$/);
	if (presetMatch) {
		return `var(--wp--preset--${presetMatch[1]}--${presetMatch[2]})`;
	}

	return value;
};

const appendBoxStyle = (
	target: AnyRecord,
	prefix: string,
	value: unknown,
): void => {
	if (!value) return;
	if (typeof value === "string") {
		target[prefix] = toCssValue(value);
		return;
	}
	if (typeof value !== "object") return;

	const propMap = {
		top: `${prefix}Top`,
		right: `${prefix}Right`,
		bottom: `${prefix}Bottom`,
		left: `${prefix}Left`,
	};

	Object.entries(propMap).forEach(([key, prop]) => {
		const boxValue = (value as AnyRecord)[key];
		if (boxValue != null) target[prop] = toCssValue(boxValue);
	});
};

export const blockSupportStyleToReactStyle = (
	attributes: BlockSupportAttributes,
): AnyRecord => {
	const supportStyle = attributes?.style;
	if (!supportStyle || typeof supportStyle !== "object") return {};

	const result: AnyRecord = {};
	const spacing = supportStyle.spacing || {};
	const border = supportStyle.border || {};
	const typography = supportStyle.typography || {};
	const color = supportStyle.color || {};

	appendBoxStyle(result, "margin", spacing.margin);
	appendBoxStyle(result, "padding", spacing.padding);

	if (typeof border.radius === "string") {
		result.borderRadius = toCssValue(border.radius);
	} else if (border.radius && typeof border.radius === "object") {
		if (border.radius.value)
			result.borderRadius = toCssValue(border.radius.value);
		if (border.radius.topLeft) {
			result.borderTopLeftRadius = toCssValue(border.radius.topLeft);
		}
		if (border.radius.topRight) {
			result.borderTopRightRadius = toCssValue(border.radius.topRight);
		}
		if (border.radius.bottomRight) {
			result.borderBottomRightRadius = toCssValue(border.radius.bottomRight);
		}
		if (border.radius.bottomLeft) {
			result.borderBottomLeftRadius = toCssValue(border.radius.bottomLeft);
		}
	}

	if (border.width) result.borderWidth = toCssValue(border.width);
	if (border.style) result.borderStyle = border.style;
	if (border.color) result.borderColor = toCssValue(border.color);

	if (typography.lineHeight)
		result.lineHeight = toCssValue(typography.lineHeight);
	if (typography.letterSpacing) {
		result.letterSpacing = toCssValue(typography.letterSpacing);
	}
	if (typography.fontStyle) result.fontStyle = typography.fontStyle;
	if (typography.fontWeight) result.fontWeight = typography.fontWeight;
	if (typography.textDecoration)
		result.textDecoration = typography.textDecoration;
	if (typography.textTransform) result.textTransform = typography.textTransform;

	if (color.text) result.color = toCssValue(color.text);
	if (color.background) result.backgroundColor = toCssValue(color.background);
	if (color.gradient) result.background = toCssValue(color.gradient);

	return result;
};

export const mergeReactStyles = (
	...styles: Array<AnyRecord | null | undefined>
) => {
	const merged = Object.assign({}, ...styles.filter(Boolean));
	return Object.keys(merged).length > 0 ? merged : null;
};

export const buildBlockSupportClasses = (
	attributes: BlockSupportAttributes,
): string => {
	const classes: string[] = [];

	if (attributes.className) classes.push(attributes.className);

	if (attributes.textColor) {
		classes.push("has-text-color", `has-${attributes.textColor}-color`);
	}

	if (attributes.backgroundColor) {
		classes.push(
			"has-background",
			`has-${attributes.backgroundColor}-background-color`,
		);
	}

	if (attributes.borderColor) {
		classes.push(
			"has-border-color",
			`has-${attributes.borderColor}-border-color`,
		);
	}

	if (attributes.gradient) {
		classes.push(
			"has-background",
			`has-${attributes.gradient}-gradient-background`,
		);
	}

	if (attributes.fontFamily) {
		classes.push(`has-${attributes.fontFamily}-font-family`);
	}

	if (attributes.fontSize) {
		classes.push(`has-${attributes.fontSize}-font-size`);
	}

	return Array.from(new Set(classes.filter(Boolean))).join(" ");
};

// ACF の値から画像URLを取り出すユーティリティ
const extractImageUrlFromAcfValue = (value: unknown): string | null => {
	if (!value) return null;

	// URL文字列そのもの
	if (typeof value === "string") {
		if (/^https?:\/\//.test(value)) return value;
		return null; // IDだけなどはここでは扱わない
	}

	// オブジェクト形式 { url: "..."} や { sizes: { large: "..." } }
	if (typeof value === "object") {
		const imageValue = value as {
			url?: string;
			sizes?: { large?: string; full?: string };
		};
		if (imageValue.url) return imageValue.url;
		if (imageValue.sizes?.large) return imageValue.sizes.large;
		if (imageValue.sizes?.full) return imageValue.sizes.full;
	}

	return null;
};

// ネストパス（"option_img_group.option_1" など）でオブジェクトを辿る
const getNested = (obj: unknown, pathStr: string): unknown => {
	if (!obj || !pathStr) return undefined;
	const keys = pathStr.split(".");
	let cur: any = obj;
	for (const key of keys) {
		if (cur == null) return undefined;
		cur = cur[key];
	}
	return cur;
};

const getSelectedTaxonomyTerms = (
	choiceTerms: SelectedTerm[],
	taxRelateType?: string,
): QueryParams => {
	const taxonomyTerms = choiceTerms.reduce<QueryParams>(
		(acc, { taxonomy, term }) => {
			if (acc.hasOwnProperty(taxonomy)) {
				acc[taxonomy] = `${acc[taxonomy]},${term.id}`;
			} else {
				acc[taxonomy] = term.id;
			}

			return acc;
		},
		{},
	);

	return {
		...taxonomyTerms,
		tax_relation: taxRelateType,
	};
};

//フロントエンドで取得した投稿データで書き換える関数
/**
 * 選んだ記事の数だけ、Slide MV の最初のスライドを複製して、値を入れる。
 */
const fillRelationContent = async (slide: Element, record: RelationRecord) => {
	const placeholders = slide.querySelectorAll(".sp_rel_content");
	if (!placeholders.length) return;

	let html = "";
	if (record.rest_base) {
		try {
			const result = await apiFetch<{ content?: { rendered?: string } }>({
				path: `/wp/v2/${record.rest_base}/${record.id}?_fields=content`,
			});
			html = result.content?.rendered ?? "";
		} catch (error) {
			console.warn(`Failed to get the content of post ${record.id}`, error);
		}
	}
	placeholders.forEach((el) => {
		if (!html) {
			removeFieldElement(el);
			return;
		}
		//段落の中には本文を入れられないので、div にする
		const content = document.createElement("div");
		content.className = el.className.replace("sp_rel_content", "sp_rel_body");
		content.style.cssText = (el as HTMLElement).style.cssText;
		content.style.visibility = "visible";
		content.innerHTML = html;
		el.replaceWith(content);
	});
};

//選んだ記事を並べ替える。「順序」は 0（未設定）を最後にし、同じ値は新しい日付を先にする（通常の投稿と同じ）
const sortRelationRecords = (
	records: RelationRecord[],
	orderBy?: string,
	order?: string,
): RelationRecord[] => {
	if (!orderBy) return records;
	const dir =
		(order ?? (orderBy === "menu_order" || orderBy === "title" ? "asc" : "desc")) ===
		"asc"
			? 1
			: -1;
	const date = (r: RelationRecord) => String(r.date ?? "");
	const menu = (r: RelationRecord) => Number(r.menu_order ?? 0);
	const title = (r: RelationRecord) =>
		String((r.title as { rendered?: string } | undefined)?.rendered ?? "");
	return [...records].sort((a, b) => {
		if (orderBy === "menu_order") {
			const za = menu(a) === 0 ? 1 : 0;
			const zb = menu(b) === 0 ? 1 : 0;
			if (za !== zb) return za - zb;
			if (menu(a) !== menu(b)) return (menu(a) - menu(b)) * dir;
			return date(b).localeCompare(date(a));
		}
		if (orderBy === "title") return title(a).localeCompare(title(b), "ja") * dir;
		if (orderBy === "date") return date(a).localeCompare(date(b)) * dir;
		return 0;
	});
};

const buildRelationSlides = async (
	el: Element,
	records: RelationRecord[],
	post_num: number,
) => {
	const swiper = el.querySelector<HTMLElement>(".swiper");
	const wrapper = swiper?.querySelector(":scope > .swiper-wrapper");
	let template = wrapper?.querySelector(":scope > .swiper-slide, :scope > a");
	//Design Group をリンクにすると a > .swiper-slide の形で保存され、Swiper がスライドと認識しない。
	//a をスライドの内側に入れ替える。
	if (template?.tagName === "A") {
		const link = template;
		const inner = link.querySelector(":scope > .swiper-slide");
		if (inner) {
			link.replaceChildren(...Array.from(inner.childNodes));
			inner.append(link);
		}
		template = inner;
	}
	if (!swiper || !wrapper || !template) return;

	//IDの付け直し（カードごとに、別のスライダーにする）
	const swiperId = `slide-rel-${post_num}-${Math.random().toString(36).slice(2, 7)}`;
	swiper.setAttribute("data-swiper-id", swiperId);
	["prev", "next", "pagination", "scrollbar"].forEach((suffix) => {
		const base =
			suffix === "prev" || suffix === "next"
				? `swiper-button-${suffix}`
				: `swiper-${suffix}`;
		el.querySelectorAll(`.${base}`).forEach((target) => {
			target.setAttribute("class", `${base} ${swiperId}-${suffix}`);
		});
	});

	//並び順は、ひな型の中の Pickup Posts の設定に従う（未設定なら、フィールドで選んだ順）
	const orderSource = wrapper.querySelector<HTMLElement>("[data-relation_field]");
	records = sortRelationRecords(
		records,
		orderSource?.dataset.order_by,
		orderSource?.dataset.order,
	);

	const slides: Element[] = [];
	for (const record of records) {
		const slide = template.cloneNode(true) as HTMLElement;
		await fillRelationContent(slide, record);
		await ModifyFieldElement(
			slide,
			record as unknown as PickupPost,
			[],
			{},
			post_num,
			"",
			"sp_rel_",
		);
		//スライドの Design Group をリンクにしたときは、記事のページを開く（通常の投稿のカードと同じ）
		slide.querySelector(":scope > a")?.setAttribute("href", record.link || "");
		slides.push(slide);
	}
	wrapper.replaceChildren(...slides);
};

const ModifyFieldElement = async (
	element: Element,
	post: PickupPost,
	taxTermObjects: TaxTermObject[],
	blockMap: BlockMap,
	post_num: number,
	urlParam = setUrlParam,
	prefix = "sp_field_",
): Promise<void> => {
	//選んだ記事の値を入れるとき（rel_ など）は、ブロックの種類を DOM から判断する
	const isRelation = prefix !== "sp_field_";
	// 最上位要素がa要素の時はそのhref属性を書き換え
	if (!isRelation && element && element.tagName === "A") {
		element.setAttribute("href", post.link || "");
	}
	//静的コレクションで取得すること
	const allElements = element.querySelectorAll("*");

	// 各要素を反復処理
	for (let i = 0; i < allElements.length; i++) {
		const el = allElements[i];

		// 要素のクラス名を取得
		const classNames =
			typeof el.className === "string" ? el.className.split(" ") : [];

		// field_を含むクラス名があるかチェック
		const hasFieldClass = classNames.some((className) =>
			className.startsWith(prefix),
		);

		if (hasFieldClass) {
			// field_を含むクラス名がある場合、そのクラス内のDOM要素を書き換える
			const fieldClassName = classNames.find((className) =>
				className.startsWith(prefix),
			);

			// field_を除いたクラス名を取得
			if (!fieldClassName) continue;
			const fieldName = fieldClassName.replace(prefix, "");
			// postオブジェクト内で、そのクラス名をキーとする値を取得

			//カスタムフィールドの値取得
			const fieldNameWithoutPrefix = fieldName.replace(/^(acf_|meta_)/, "");
			const costumFieldValue = searchFieldObjects(
				{ ...post.acf, ...post.meta },
				fieldNameWithoutPrefix,
			);

			//ビルトインのフィールド名があればその値をとり、なければカスタムフィールドの値をとる
			const fieldValue = (post[fieldName] || costumFieldValue) as any;

			//フィールドとブロックの対応マップからブロック名を抽出
			const blockName = isRelation
				? blockNameOf(el)
				: getBlockMapValue(blockMap, fieldName);

			//投稿オブジェクトのフィールドを Slide MV に割り当てたときは、記事ごとのスライドにする
			if (
				el.classList.contains("wp-block-itmar-slide-mv") &&
				isRelationList(fieldValue)
			) {
				await buildRelationSlides(el, fieldValue, post_num);
				continue;
			}

				//値が空のカスタムフィールド（動画のURLなど、任意の項目）は、ひな型の仮の文字やボタンを残さず、要素ごと取り除く
				const isCustomFieldName = /^(acf_|meta_)/.test(fieldName);
				const isEmptyValue =
					fieldValue === undefined ||
					fieldValue === null ||
					fieldValue === "" ||
					(Array.isArray(fieldValue) && fieldValue.length === 0);
				if (
					(isCustomFieldName || isRelation) &&
					isEmptyValue &&
					(blockName === "itmar/design-title" ||
						blockName === "itmar/design-button" ||
						blockName === "core/paragraph" ||
						blockName === "itmar/slide-mv" ||
						blockName === "core/video")
				) {
					removeFieldElement(el);
					continue;
				}

			//フィールドの種類によって書き換え方が変わる
			switch (blockName) {
				case "itmar/design-title":
					//クラス名にitmar_link_blockが含まれるときに処理
					if (classNames.includes("itmar_link_block")) {
						const aElement = el.querySelector("a");
						aElement?.setAttribute("href", String(fieldValue));
					} else {
						//クラス名にitmar_link_blockが含まれないときに処理
						const hElement = el.querySelector("h1, h2, h3, h4, h5, h6");

						if (hElement) {
							//titleTypeを取り出す
							const titleType = el.getAttribute("data-title_type");

							// divのテキストノードを書き換える
							let dispContent = "";
							if (fieldName === "date") {
								//デザインタイトルのタイトルタイプがdateならフォーマットをあてる
								if (titleType === "date") {
									//date_formatを取り出す
									const dateFormat =
										el.getAttribute("data-user_format") || "%s";
									dispContent = format(dateFormat, fieldValue, getSettings());
								} else {
									dispContent = fieldValue;
								}
							} else if (fieldName === "title") {
								//rendered は HTML（引用符などが &#8220; になる）なので、textContent に入れる前に文字へ戻す
									const decoder = document.createElement("textarea");
									decoder.innerHTML = fieldValue.rendered;
									dispContent = decoder.value;
							} else {
								dispContent = fieldValue;
							}

							const formatContent = displayFormated(
								dispContent,
								el.getAttribute("data-user_format"),
								el.getAttribute("data-free_format"),
								el.getAttribute("data-decimal"),
							);

							hElement.textContent = formatContent;
						}
					}

					break;

				case "core/paragraph":
					// pの内容を書き換える
					if (isRelation && fieldName !== "excerpt" && fieldName !== "date") {
						//タイトルは { rendered }（HTML の文字参照を含む）
						const decoder = document.createElement("textarea");
						decoder.innerHTML = String(fieldValue.rendered ?? fieldValue);
						el.textContent = decoder.value;
					} else if (fieldName === "excerpt") {
						el.innerHTML = fieldValue.rendered;
					} else if (fieldName === "date") {
						el.textContent = format(
							getSettings().formats.date,
							fieldValue,
							getSettings(),
						);
					} else {
						el.innerHTML = fieldValue;
					}

					break;
				case "core/post-content":
					//投稿の本文（デザインブロックを含む）を、そのまま入れる。スタイルは、追加された要素に、各ブロックのビュースクリプトが当てる
					el.innerHTML =
						typeof fieldValue === "object" && fieldValue
							? fieldValue.rendered || ""
							: fieldValue || "";

					//差し込んだ本文を、各ブロックのビュースクリプトに知らせる（目次など）。コードの色分けも、ここで当てる
					notifyContentInjected();

					break;
				case "core/image":
					const iElement = el.querySelector("img");
					if (!iElement) break;
					// 現在のmediaIdを取得（イメージ要素にクラス名がある場合）
					const currentMediaId = iElement.classList
						.toString()
						.match(/wp-image-(\d+)/)
						? iElement.classList.toString().match(/wp-image-(\d+)/)[1]
						: undefined;

					if (iElement) {
						if (!fieldValue && (!currentMediaId || isRelation)) {
							iElement.removeAttribute("srcset");
							//mediaIDがセットされていなければノーイメージ画像を設定して終了
							iElement.classList.remove(`wp-image-${currentMediaId}`);
							iElement.classList.add("wp-image-000");
							iElement.removeAttribute("srcset");
							iElement.style.objectFit = "contain";
							iElement.src = `${itmar_option.plugin_url}/assets/no-image.png`;
							iElement.alt = __("There is no image set.", "query-blocks");
							break;
						}

						// img要素の属性を更新
						iElement.src = fieldValue.source_url;
						iElement.srcset = Object.entries(
							fieldValue.media_details.sizes as Record<string, MediaSize>,
						)
							.map(([name, size]) => `${size.source_url} ${size.width}w`)
							.join(", ");
						iElement.width = fieldValue.media_details.width;
						iElement.height = fieldValue.media_details.height;
						iElement.alt = fieldValue.alt_text;
						// クラス名を更新
						iElement.classList.remove(`wp-image-${currentMediaId}`);
						iElement.classList.add(`wp-image-${fieldValue.id}`);
					}

					break;
				case "core/video":
					//動画のURL（ファイル / YouTube / Vimeo）を、プレーヤーにして入れる
					renderVideoField(el, String(fieldValue));
					break;
				case "itmar/design-button":
					const buttonElement = el.querySelector("button");
					if (!buttonElement) break;
					//投稿へのリンクには、絞り込みの条件（urlParam）を引き継ぐ。カスタムフィールドのURL（外部のサイトなど）には、付けない
					const valWithPrm =
						fieldName === "link"
							? `${fieldValue}${urlParam}`
							: String(fieldValue);
					buttonElement.setAttribute("data-selected_page", valWithPrm);
					break;
				case "itmar/slide-mv":
					jQuery(function ($) {
						const $el = $(el);

						//swiper独自ID
						const swiperId = `slide-${post_num}`;
						const clone_swiper = $el.find(".swiper");

						//IDの付け直し
						clone_swiper.removeData("swiper-id");
						clone_swiper.attr("data-swiper-id", swiperId);
						const classPrefixMap = {
							prev: "swiper-button-prev",
							next: "swiper-button-next",
							pagination: "swiper-pagination",
							scrollbar: "swiper-scrollbar",
						};

						Object.entries(classPrefixMap).forEach(([suffix, baseClass]) => {
							const $target = clone_swiper.parent().find(`.${baseClass}`);
							$target.each(function () {
								const currentClasses = ($(this).attr("class") || "").split(
									/\s+/,
								);
								const filteredClasses = currentClasses.filter(
									(cls) => cls === baseClass,
								);
								// 新しい `${swiperId}-${suffix}` を追加
								filteredClasses.push(`${swiperId}-${suffix}`);
								$(this).attr("class", filteredClasses.join(" "));
							});
						});
						//swiper-wrapper内からswiper-slideを抽出
						const wrapper = clone_swiper.find(".swiper-wrapper");
						const templateSlide = wrapper.find(".swiper-slide").first();
						//swiper-wrapperオブジェクトをクリア
						clone_swiper.empty();
						// 新しい swiper-wrapper を作成
						const newWrapper = $('<div class="swiper-wrapper"></div>');
						// valueの件数にあわせて、ひな型を複製
						if (fieldValue) {
							(fieldValue as ImageNode[]).forEach((imgNode) => {
								const newSlide = templateSlide.clone(true); // trueでイベントもコピー
								//img要素を取り出し画像を差し替え
								const $img = newSlide.find("img").first();
								if (imgNode.type === "image") {
									$img.attr("src", imgNode.url);
									$img.attr("alt", imgNode.alt || "");
									// ひな型の画像（サンプル）の srcset / sizes が残ると、ブラウザは src ではなく srcset を優先し、サンプル画像が出る。
									// ひな型の画像がメディアライブラリに登録されているサイト（移植先など）では、WordPress が、この srcset を付ける
									$img.removeAttr("srcset").removeAttr("sizes");
									newWrapper.append(newSlide);
								}
							});
						}
						//新しいswiper-wrapperを追加
						clone_swiper.append(newWrapper);
					});
					break;
			}
		}

		// tax_を含むクラス名があるかチェック
		const hasTaxClass = classNames.some((className) =>
			className.startsWith("tax_"),
		);
		if (hasTaxClass) {
			//taxTermObjectsに値がわたっているか
			if (taxTermObjects.length > 0) {
				// tax_を含むクラス名がある場合、そのクラス内のDOM要素を書き換える
				const taxClassName = classNames.find((className) =>
					className.startsWith("tax_"),
				);
				// tax_を除いたクラス名を取得
				if (!taxClassName) continue;
				const taxName = taxClassName.replace("tax_", "");
				//親要素を取得
				const parent = el.parentElement;

				// taxTermObjectsで、taxonomy名をキーとする値を取得
				for (const obj of taxTermObjects) {
					const entries = Object.entries(obj);

					if (entries.length === 0) continue;

					const [tax, values] = entries[0];

					if (tax !== taxName) {
						// このオブジェクトのタクソノミーが taxName と違う場合はスキップ
						continue;
					}

					// values が 0 件なら、この DOM 要素を削除してスキップ
					if (!values || values.length === 0) {
						el.remove();
						continue;
					}
					// values が配列であることを想定（ターム名の配列）
					values.forEach((termName, index) => {
						// 1つ目のタームは元の el を使い、それ以降は複製して兄弟要素に追加
						const cloneTermElm = (
							index === 0 ? el : el.cloneNode(true)
						) as Element;

						// hタグ内の要素を書き換え
						const hTags = cloneTermElm.querySelectorAll(
							"h1, h2, h3, h4, h5, h6",
						);
						hTags.forEach((hTag) => {
							// h タグテキストノードを termName に書き換え
							hTag.textContent = termName;
						});

						// 2個目以降は DOM に追加
						if (index > 0) {
							parent?.appendChild(cloneTermElm);
						}
					});
				}
			}
		}
		//itmaroon-masonry-gridをクラス名として持つ要素を取得
		const hasMasonryClass = classNames.includes("wp-block-itmar-masonry-mv");

		if (hasMasonryClass) {
			// ★ この el がマソンリーのグリッド要素
			const gridEl = el.querySelector(".itmar-masonry-grid");
			if (!gridEl) continue;
			let images: ImageNode[] = [];

			//レスポンシブのフラグ
			const isMobile =
				typeof mobile_flg !== "undefined"
					? mobile_flg
					: window.matchMedia("(max-width: 767px)").matches;

			if (gridEl?.getAttribute("data-source-type") === "dynamic") {
				//data-source-typeがdynamicのときだけ
				// 1) data-choice-fields を配列に戻す
				let choiceFields = [];
				const choiceAttr = gridEl.getAttribute("data-choice-fields");

				if (choiceAttr) {
					try {
						choiceFields = JSON.parse(choiceAttr); // ["content","featured_media","acf_gallery",...]
					} catch (e) {
						console.error("Failed to parse data-choice-fields:", e);
						choiceFields = [];
					}
				}

				// 2) choiceFields に従って post から画像URLを集める

				for (const field of choiceFields) {
					// 本文内の画像 (content)
					if (field === "content") {
						const content = post.content as
							| { rendered?: string }
							| string
							| undefined;
						const html =
							typeof content === "object"
								? content.rendered || ""
								: content || "";
						if (html) {
							const tmp = document.createElement("div");
							tmp.innerHTML = html;
							const imgs = tmp.querySelectorAll("img");
							imgs.forEach((img) => {
								if (img.src) {
									images.push({
										url: img.src,
										alt: img.alt || "",
										type: "content",
										field: "content",
									});
								}
							});
						}
					}
					// アイキャッチ画像 (featured_media)
					else if (field === "featured_media") {
						const featuredMedia = post.featured_media as MediaInfo | undefined;
						const url = featuredMedia?.source_url;
						if (url) {
							images.push({
								url,
								alt:
									typeof post.title === "object"
										? post.title?.rendered || ""
										: post.title || "",
								type: "featured_media",
								field: "featured_media",
							});
						}
					}
					// ACF 系 (acf_***)
					else if (field.startsWith("acf_")) {
						// "acf_gallery" や "acf_option_img_group.option_1" など
						const acfPath = field.slice(4); // "acf_" 以降 → "gallery", "option_img_group.option_1" など
						const acfRoot = post.acf || {};
						const value = getNested(acfRoot, acfPath);

						if (!value) continue;

						// gallery (配列) の場合
						if (Array.isArray(value)) {
							value.forEach((item) => {
								const url = extractImageUrlFromAcfValue(item);
								if (url) {
									images.push({
										url,
										alt: (item as { alt?: string })?.alt || "",
										type: "acf_gallery",
										field,
									});
								}
							});
						} else {
							// 単一画像フィールド
							let media_info: MediaInfo | null = null;
							if (typeof value === "string" && !/^\d+$/.test(value.trim())) {
								/*
								 * 値が URL の文字列のとき（戻り値が URL の画像フィールド、または、ページの URL を入れたフィールド）。
								 * メディアの ID ではないので、メディア情報は取りに行かない（取りに行くと 404 で、カード全体が出なくなる）。
								 * 画像の URL ならそのまま使い、画像でなければ、取り入れない。
								 */
								if (/\.(jpe?g|png|gif|webp|avif|svg)(\?.*)?$/i.test(value.trim())) {
									images.push({
										url: value.trim(),
										alt: "",
										type: "acf_image",
										field,
									});
								}
							} else {
								try {
									media_info = await getMediaInfoFromAPI(
										value as string | number | MediaInfo,
									);
								} catch (error) {
									console.warn(`Failed to get media for "${field}"`, error);
								}
							}
							if (media_info) {
								images.push({
									url: media_info.source_url,
									alt: media_info.alt_text || "",
									type: "acf_image",
									field,
								});
							}
						}
					}
				}

				//設定されたカラム数の取得
				const mobileColumns = gridEl.getAttribute("data-mobile-columns");
				const defaultColumns = gridEl.getAttribute("data-default-columns");

				const columns = isMobile
					? parseInt(mobileColumns || defaultColumns || "1", 10)
					: parseInt(defaultColumns || "1", 10);
				//マソンリーレイアウト初期化
				MasonryControl(gridEl, images, {
					columns,
					renderItems: true, // フロントではこの関数内で <figure> を描画
				});
			} else {
				images = isMobile
					? JSON.parse(gridEl.getAttribute("data-mobile-media"))
					: JSON.parse(gridEl.getAttribute("data-default-media"));
			}

			//swiperのスライドDOMを再構築
			const swiperEls = el.querySelectorAll(".swiper");
			if (swiperEls.length > 0) {
				// swiperEls は NodeList
				swiperEls.forEach((el) => {
					jQuery(function ($) {
						const clone_swiper = $(el);
						//swiper独自ID
						const swiperId = `slide-${post_num}`;

						//IDの付け直し
						clone_swiper.removeData("swiper-id");
						clone_swiper.attr("data-swiper-id", swiperId);
						const classPrefixMap = {
							prev: "swiper-button-prev",
							next: "swiper-button-next",
							pagination: "swiper-pagination",
							scrollbar: "swiper-scrollbar",
						};

						Object.entries(classPrefixMap).forEach(([suffix, baseClass]) => {
							const $target = clone_swiper.parent().find(`.${baseClass}`);
							$target.each(function () {
								const currentClasses = ($(this).attr("class") || "").split(
									/\s+/,
								);
								const filteredClasses = currentClasses.filter(
									(cls) => cls === baseClass,
								);
								// 新しい `${swiperId}-${suffix}` を追加
								filteredClasses.push(`${swiperId}-${suffix}`);
								$(this).attr("class", filteredClasses.join(" "));
							});
						});
						//swiper-wrapper内からswiper-slideを抽出
						const wrapper = clone_swiper.find(".swiper-wrapper");
						const templateSlide = wrapper.find(".swiper-slide").first();
						//swiper-wrapperオブジェクトをクリア
						clone_swiper.empty();
						// 新しい swiper-wrapper を作成
						const newWrapper = $('<div class="swiper-wrapper"></div>');

						// valueの件数にあわせて、ひな型を複製
						if (images) {
							images.forEach((imgNode) => {
								const newSlide = templateSlide.clone(true); // trueでイベントもコピー
								//img要素を取り出し画像を差し替え
								const $img = newSlide.find("img").first();
								$img.attr("src", imgNode.url);
								$img.attr("alt", imgNode.alt || "");
								$img.removeAttr("srcset").removeAttr("sizes");
								newWrapper.append(newSlide);
							});
						}

						//新しいswiper-wrapperを追加
						clone_swiper.append(newWrapper);
					});
				});
			}
			//masonry画像のクリックイベント
			jQuery(function ($) {
				$(gridEl).on("click", ".itmar-masonry-link", function (e) {
					e.preventDefault();

					const $link = $(this);

					const index = parseInt(String($link.data("masonry-index") || 0), 10);

					const $blockRoot = $(this).closest(".wp-block-itmar-masonry-mv");
					const $innerBlocks = $blockRoot.find(".itmar-masonry-inner-blocks");

					// query-blocksは表示とスライド番号の通知だけを担当する。
					$innerBlocks.children().show();

					$innerBlocks
						.find(".wp-block-itmar-slide-mv .swiper")
						.each(function () {
							this.dispatchEvent(
								new CustomEvent("itmar:slide-mv-request", {
									bubbles: true,
									detail: { index },
								}),
							);
						});
				});
			});
		}
	}
};

//クローン生成の関数
const buildClone = (selected: Element): Element => {
	const $clone = jQuery(selected).clone();
	$clone
		.find(
			".hide-wrapper > .wp-block-itmar-design-title, .wp-block-itmar-design-button, .itmar_ex_block, .itmar_ex_block_wrapper",
		)
		.each(function () {
			const $el = jQuery(this);
			$el.css("visibility", "visible");
			if ($el.parent().hasClass("hide-wrapper")) $el.unwrap();
		});

	return $clone[0];
};

//カードの高さまで、上から下へ開くアニメーション。動きを減らす設定のときは何もしない
const openDown = (
	container: HTMLElement,
	fromHeight: number,
	cards: Element[],
) => {
	if (
		typeof container.animate !== "function" ||
		window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
		cards.length === 0
	) {
		return;
	}
	const toHeight = container.getBoundingClientRect().height;
	if (!fromHeight || !toHeight || fromHeight === toHeight) {
		//高さが同じでも、カードはふわっと見せる
		cards.forEach((card) =>
			(card as HTMLElement).animate?.([{ opacity: 0 }, { opacity: 1 }], {
				duration: 400,
				easing: "ease-out",
			}),
		);
		return;
	}
	const prevOverflow = container.style.overflow;
	container.style.overflow = "hidden";
	const anim = container.animate(
		[{ height: `${fromHeight}px` }, { height: `${toHeight}px` }],
		{ duration: 500, easing: "ease-in-out" },
	);
	cards.forEach((card) =>
		(card as HTMLElement).animate?.([{ opacity: 0 }, { opacity: 1 }], {
			duration: 500,
			easing: "ease-out",
		}),
	);
	const done = () => {
		container.style.overflow = prevOverflow;
	};
	anim.onfinish = done;
	anim.oncancel = done;
};

//テンプレートにコンテンツを流し込む関数
const replaceContent = async (
	pickpData: PickupPost[],
	target_block: Element | null,
	block_map: BlockMap,
	fillFlg: boolean,
	pickupType: string | undefined,
	dispTaxonomies: string[],
	urlParam = setUrlParam,
	singleUnit = false,
): Promise<void> => {
	if (!target_block) return;
	//通常のpickup
	if (!fillFlg) {
		const template = target_block.querySelector(".template_unit");

		if (!template) return; // 念のため防御

		//この描画の通し番号。絞り込みやページ送りで続けて呼ばれたとき、古い描画が後から割り込まないようにする
		const holder = target_block as Element & { __pickupRun?: number };
		const runId = (holder.__pickupRun = (holder.__pickupRun || 0) + 1);

		// ② .template_unit の「子要素」を配列にする
		const target_array = Array.from(template.children);

		const def_tax_map: Record<string, string> = {
			category: "categories",
			post_tag: "tags",
			// 例: カスタムタクソノミー 'product_cat' が REST で /wp/v2/product_cat ならそのまま
		};

		//1件分のカードを、ひな型から作ってデータを入れる（まだページには入れない）
		const buildCard = async (
			pickup: PickupPost,
			i: number,
		): Promise<Element | null> => {
			const featuredMedia = pickup.featured_media;
			let aspectRatio = 1.2;
			if (featuredMedia) {
				const mediaInfo = await getMediaInfoFromAPI(featuredMedia);
				if (mediaInfo) {
					pickup.featured_media = mediaInfo;
					aspectRatio =
						mediaInfo.media_details.width / mediaInfo.media_details.height;
				}
			}
			// ③ 配列から1つ選別（selectTemplateUnit が要素を返す想定）
			const selected =
				pickupType === "single" || singleUnit
					? target_array[0]
					: selectTemplateUnit(target_array, aspectRatio, i + 1);

			if (!selected) return null;

			// ④ 選ばれた要素をクローン
			const clone = buildClone(selected);

			//投稿に紐づいたターム情報を取得
			const taxTermObjects: TaxTermObject[] = [];
			for (const tax of dispTaxonomies) {
				const endpoint = def_tax_map[tax] ?? tax;
				try {
					const term_info = (await apiFetch({
						path: `/wp/v2/${endpoint}?post=${pickup.id}`,
					})) as Array<{ name: string }>;
					taxTermObjects.push({ [tax]: term_info.map((term) => term.name) });
				} catch (error) {
					//その投稿タイプに結びついていない分類などで、取得に失敗することがある。
					//この分類のチップだけを空にして、カード全体の描画は続ける
					console.warn(`Failed to get terms of "${tax}" for post ${pickup.id}`, error);
					taxTermObjects.push({ [tax]: [] });
				}
			}

			//ブロック要素にデータを注入する（終わるまで待つ）
			await ModifyFieldElement(
				clone,
				pickup,
				taxTermObjects,
				block_map,
				i,
				urlParam,
			);
			return clone;
		};

		//全件を並べて取得する。ひな型は、その間ずっと見せておく
		let cards: (Element | null)[] = [];
		try {
			cards = await Promise.all(
				pickpData.map((pickup, i) => buildCard(pickup, i)),
			);
		} catch (error) {
			console.error(error);
		}

		//後から別の描画が始まっていたら、これは捨てる
		if (holder.__pickupRun !== runId) return;

		const readyCards = cards.filter((card): card is Element => !!card);

		//ひな型の高さ（開くアニメーションの出発点）
		const fromHeight = (template as HTMLElement).getBoundingClientRect().height;

		//ひな型を消して、全部のカードを一度に入れる
		(template as HTMLElement).style.display = "none";
		const fragment = document.createDocumentFragment();
		readyCards.forEach((card) => fragment.appendChild(card));
		target_block.appendChild(fragment);
		//切り離した状態で作ったカードは、ここで初めて文書に入る。本文のスクリプトは、これを待つ
		notifyContentInjected();
		//template 内の .hide-wrapper を全部探す
		const wrappers = template.querySelectorAll(".hide-wrapper");
		wrappers.forEach((wrapper) => {
			const parent = wrapper.parentElement;
			if (!parent) return;

			// .hide-wrapper の中身をすべて親の直下に移動
			while (wrapper.firstChild) {
				parent.insertBefore(wrapper.firstChild, wrapper);
			}

			// 空になった .hide-wrapper を削除
			parent.removeChild(wrapper);
		});

		//ひな型の高さから、カードの高さまで、下へ開く（アコーディオン）
		openDown(target_block as HTMLElement, fromHeight, readyCards);
	} else {
		const target_array = Array.from(target_block.children);
		for (const [i, pickup] of pickpData.entries()) {
			const featuredMedia = pickup.featured_media;
			if (featuredMedia) {
				const mediaInfo = await getMediaInfoFromAPI(featuredMedia);
				if (mediaInfo) {
					pickup.featured_media = mediaInfo;
				}
			}
			if (target_array[i]) {
				void ModifyFieldElement(
					target_array[i],
					pickup,
					[],
					block_map,
					i,
					urlParam,
				);
			}
		}
		target_array.forEach((parent) => {
			if (!parent) return;

			// 親の直下にある .hide-wrapper を探す
			const wrapper = Array.from(parent.children).find((child) =>
				child.classList.contains("hide-wrapper"),
			);

			if (!wrapper) return;

			// wrapper の子要素を wrapper の前にどんどん移動
			while (wrapper.firstChild) {
				parent.insertBefore(wrapper.firstChild, wrapper);
			}

			// 最後に wrapper 自体を削除
			parent.removeChild(wrapper);
		});
	}
};

//テンプレートを選択する関数
function selectTemplateUnit(
	templateUnits: Element[],
	aspectRatio: number,
	itmNum: number,
): Element | undefined {
	let retTemplate;
	if (aspectRatio > 1.2 && itmNum % 2 !== 0) {
		retTemplate = templateUnits[0];
	} else if (aspectRatio > 1.2 && itmNum % 2 === 0) {
		retTemplate = templateUnits[1];
	} else if (aspectRatio < 0.8 && itmNum % 2 !== 0) {
		retTemplate = templateUnits[2];
	} else if (aspectRatio < 0.8 && itmNum % 2 === 0) {
		retTemplate = templateUnits[3];
	} else {
		retTemplate = templateUnits[(itmNum - 1) % 2];
	}
	return retTemplate;
}

//ピックアップ投稿の表示（ダイナミックブロックと同様の表示）・ページネーションの処理
export const pickupChange = (
	pickup: HTMLElement,
	fillFlg: boolean,
	currentPage = 0,
	queryState: PickupQueryState | null = null,
): Promise<{
	total: number;
	posts: PickupPost[];
	rawPosts: PickupPost[];
	targetIndex: number;
} | void> | void => {
	const pickupId = pickup.dataset.pickup_id;
	const pickupType = pickup.dataset.pickup_type;
	const pickupQury = pickup.dataset.pickup_query;
	//カードのレイアウト。single / row は、ひな型1つを全部の投稿で使う
	const cardLayout = pickup.dataset.card_layout;
	const singleUnit = cardLayout === "single" || cardLayout === "row";
	const numberOfItems = pickup.dataset.number_of_items;
	//並び順（未設定なら指定しない＝公開日の新しい順）
	const orderBy = pickup.dataset.order_by;
	const orderDir =
		pickup.dataset.order ??
		(orderBy === "menu_order" || orderBy === "title" ? "asc" : "desc");
	//const selectedRest = pickup.dataset.selected_rest;
	const selectedSlug = pickup.dataset.selected_slug;
	const taxRelateType = pickup.dataset.tax_relate_type;
	const searchFields = JSON.parse(pickup.dataset.search_fields || "[]"); //検索対象のカスタムフィールド
	const choiceFields = JSON.parse(pickup.dataset.choice_fields || "[]");
	const dispTaxonomies = JSON.parse(
		pickup.dataset.disp_taxonomies || "[]",
	) as string[];
	const blockMap = JSON.parse(pickup.dataset.block_map || "{}") as BlockMap;

	// ✅ Store 等から渡された state を優先（なければ従来のグローバルを使う）
	const qs: PickupQueryState = queryState || {};
	const _termQueryObj = qs.termQueryObj ?? termQueryObj;
	const _termParamObj = qs.termParamObj ?? termParamObj;
	const _periodQueryObj = qs.periodQueryObj ?? periodQueryObj;
	const _periodDisp = qs.periodDisp ?? periodDisp;
	const _searchKeyWord = qs.searchKeyWord ?? searchKeyWord;

	// ✅ setUrlParam はこの関数内だけで完結させる（グローバル依存を減らす）
	let _setUrlParam = "";

	// ひな型の要素をスケルトンスクリーンでラップする
	const targets = pickup.querySelectorAll(
		".unit_hide .wp-block-itmar-design-title, .wp-block-itmar-design-button, .itmar_ex_block",
	);
	targets.forEach((el) => {
		// <div class="hide-wrapper"></div> を作成
		const wrapper = document.createElement("div");
		wrapper.className = "hide-wrapper";

		// el の前に wrapper を挿入して、el を wrapper の中に移動
		el.parentNode?.insertBefore(wrapper, el);
		wrapper.appendChild(el);

		// 中身を非表示
		(el as HTMLElement).style.visibility = "hidden";
	});

	//swiperが親要素でない場合
	if (!fillFlg) {
		//ひな型部分を表示
		const template = pickup.querySelector(".template_unit");
		if (!template) return; // 念のため防御
		(template as HTMLElement).style.display = "block";

		// まず .template_unit 以外の子要素を削除
		Array.from(pickup.children).forEach((child) => {
			if (!child.classList.contains("template_unit")) {
				child.remove();
			}
		});
	}

	//タームのセレクトオブジェクト
	const selectTerms =
		_termParamObj && Object.keys(_termParamObj).length > 0
			? _termParamObj
			: getSelectedTaxonomyTerms(_termQueryObj, taxRelateType);

	//URLパラメータの生成
	const termPrm = selectTerms
		? `terms=${encodeURIComponent(JSON.stringify(selectTerms))}`
		: "";

	const keyWordPrm = _searchKeyWord
		? `keyWord=${encodeURIComponent(_searchKeyWord)}`
		: "";

	const periodPrm = _periodDisp
		? `period=${encodeURIComponent(_periodDisp)}`
		: "";
	// パラメータを配列にまとめて、空文字を除外
	const params = [keyWordPrm, periodPrm, termPrm].filter(
		(param) => param !== "",
	);
	// パラメータが存在する場合のみ`?`で結合
	_setUrlParam = params.length > 0 ? `?${params.join("&")}` : "";

	//post-filterの操作による変更である場合に現在のURLに追加
	const currentUrl = new URL(window.location.href);
	if (keyWordPrm) {
		currentUrl.searchParams.set("keyWord", _searchKeyWord);
	} else {
		currentUrl.searchParams.delete("keyWord");
	}

	if (periodPrm) {
		currentUrl.searchParams.set("period", _periodDisp);
	} else {
		currentUrl.searchParams.delete("period");
	}

	if (_termQueryObj.length === 0 && !_termParamObj) {
		currentUrl.searchParams.delete("terms");
	} else {
		currentUrl.searchParams.set("terms", JSON.stringify(selectTerms));
	}
	// URLを更新
	history.pushState(null, "", currentUrl);

	//全体のクエリオブジェクト
	const query =
		pickupQury === "nomal"
			? {
					search: _searchKeyWord,
					custom_fields: choiceFields,
					search_fields: searchFields,
					post_type: selectedSlug,
					per_page: pickupType === "multi" ? numberOfItems : -1,
					page: currentPage + 1,
					...selectTerms,
					..._periodQueryObj,
					...(orderBy
						? {
								//メニュー順が同じ投稿は、公開日で並べる
								orderby: orderBy === "menu_order" ? "menu_order date" : orderBy,
								order: orderDir,
						  }
						: {}),
			  }
			: {
					custom_fields: choiceFields,
					post_type: selectedSlug,
					per_page: numberOfItems,
					...selectTerms,
					meta_key: "view_counter",
					orderby: "meta_value_num",
					order: "desc", // 降順 (アクセス数の多い順)
			  };

	//カスタムエンドポイントから投稿データを取得
	return getSearchRecordsFromAPI(query)
		.then((data) => {
			let targetIndex = -1;
			const rawPosts: PickupPost[] = data?.posts ?? [];

			let postsToRender: PickupPost[] = [];
			if (pickupType === "multi") {
				postsToRender = rawPosts;
			} else {
				//現在の投稿を探す。IDがあればIDで（翻訳版は同じスラッグを持つので、スラッグでは区別できない）
				//wp_localize_script は数値を文字列にして渡す（"5403"）。厳密比較のため、数値にそろえる
				const currentId = Number(itmar_post_option?.id) || 0;
				targetIndex = currentId
					? rawPosts.findIndex((post) => Number(post.id) === currentId)
					: rawPosts.findIndex(
							(post) => post.link?.includes(itmar_post_option?.slug || ""),
					  );
				if (targetIndex !== -1) postsToRender = [rawPosts[targetIndex]];
			}

			const target_block = !fillFlg ? pickup : pickup.parentElement;

			void replaceContent(
				postsToRender,
				target_block,
				blockMap,
				fillFlg,
				pickupType,
				dispTaxonomies,
				_setUrlParam,
				singleUnit,
			);

			const total = data?.total ?? 0;

			return {
				total,
				posts: postsToRender,
				rawPosts,
				targetIndex,
			};
		})
		.catch((error) => console.error(error));
};

//URLの terms をターム情報に変換する関数は、termParam.ts に共通化した（IDもスラッグも受け付ける）
export { paramToObject } from "./termParam";
