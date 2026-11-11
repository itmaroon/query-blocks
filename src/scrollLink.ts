/**
 * スクロール連動
 *
 * Pickup Posts の各項目が画面の中央を通過したとき、同じセクション内の slide-mv を、
 * 項目と同じ順番のスライドへ切り替える。
 *
 * - query-blocks は「どの項目が中央にあるか」の通知だけを担当する。
 * - 切り替えの実行は slide-blocks 側（itmar:slide-mv-request イベント）が行う。
 */

type LinkState = {
	observer: IntersectionObserver | null;
	lastIndex: number;
};

const linkStates = new WeakMap<HTMLElement, LinkState>();

//連動先の slide-mv の .swiper を探す。Pickup Posts から親をたどり、最初に見つかったものを使う
const findLinkedSwiper = (pickupEl: HTMLElement): HTMLElement | null => {
	let scope = pickupEl.parentElement;
	while (scope && scope !== document.body) {
		const found = Array.from(
			scope.querySelectorAll<HTMLElement>(".wp-block-itmar-slide-mv .swiper"),
		).find((swiper) => !pickupEl.contains(swiper));
		if (found) return found;
		scope = scope.parentElement;
	}
	return null;
};

//描画済みの項目（ひな形の .template_unit を除く直下の子）
const getRenderedUnits = (pickupEl: HTMLElement): HTMLElement[] =>
	Array.from(pickupEl.children).filter(
		(child): child is HTMLElement =>
			child instanceof HTMLElement && !child.classList.contains("template_unit"),
	);

const observeUnits = (pickupEl: HTMLElement, state: LinkState): void => {
	state.observer?.disconnect();
	state.observer = null;

	const units = getRenderedUnits(pickupEl);
	const swiper = findLinkedSwiper(pickupEl);
	if (units.length === 0 || !swiper) return;

	// 画面の縦の中央に引いた細い帯（高さ 2%）を、項目が横切ったときに反応させる。
	// 高さ 0 の線にすると、Safari（iPhone）では、項目が重なっても反応しないことがあるため、帯にする
	const observer = new IntersectionObserver(
		(entries) => {
			entries.forEach((entry) => {
				if (!entry.isIntersecting) return;
				const index = units.indexOf(entry.target as HTMLElement);
				if (index < 0 || index === state.lastIndex) return;
				state.lastIndex = index;

				swiper.dispatchEvent(
					new CustomEvent("itmar:slide-mv-request", {
						bubbles: true,
						detail: { index, animate: true, linked: true },
					}),
				);
			});
		},
		{ rootMargin: "-49% 0px -49% 0px", threshold: 0 },
	);

	units.forEach((unit) => observer.observe(unit));
	state.observer = observer;
};

export const setupScrollLink = (pickupEl: HTMLElement): void => {
	if (linkStates.has(pickupEl)) return;

	const state: LinkState = { observer: null, lastIndex: -1 };
	linkStates.set(pickupEl, state);

	// 項目は非同期で描画され、絞り込みやページ送りでも描き直される。追加・削除のたびに監視し直す
	let timer: number | undefined;
	const rebuild = () => {
		window.clearTimeout(timer);
		timer = window.setTimeout(() => {
			state.lastIndex = -1;
			observeUnits(pickupEl, state);
		}, 50);
	};

	new MutationObserver(rebuild).observe(pickupEl, { childList: true });
	rebuild();
};
