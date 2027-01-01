import { readFileSync } from "node:fs";
import { stillMark } from "../../apps/web/src/lib/core/identity/mark-svg";
import { letters } from "../../apps/web/src/lib/core/identity/signature";

type Emit = (path: string, data: string) => void;

// The site inlines multiple SVGs per document. Each illustration needs its own
// paint servers so hiding one card never removes a neighboring tile's fill.
function embed(mark: string, name: string, attributes: string) {
	return mark
		.trim()
		.replace(/width="\d+" height="\d+"/, attributes)
		.replaceAll(' id="form"', "")
		.replaceAll('id="rox-', `id="rox-${name}-`)
		.replaceAll("url(#rox-", `url(#rox-${name}-`)
		.replaceAll("<rect ", '<rect data-rox-tile="true" ');
}

function wordmark(mark: string) {
	// The name stands still in the same quarters while the tile turns.
	const name = letters.map((turns, i) =>
		`  <g transform="translate(${92 + i * 72} -10) scale(1.2)">${stillMark(["currentColor", "currentColor", "currentColor"], turns)}</g>`,
	);
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 333 100" width="100%" height="100%" role="img" aria-label="Rox">
${embed(mark, "wordmark", 'width="100" height="100"')}
${name.join("\n")}
</svg>\n`;
}

export function siteIllustrations(mark: string, emit: Emit) {
	for (const path of [
		"docs/logo/dark.svg",
		"docs/logo/light.svg",
		"marketing/src/assets/app-icons/macro-logo.svg",
		"marketing/src/assets/designs/design-mark.svg",
	]) {
		const name = path.split("/").pop()?.replace(".svg", "") ?? "mark";
		emit(`apps/${path}`, embed(mark, name, 'width="100%" height="100%"') + "\n");
	}
	emit("apps/marketing/src/assets/logos/macro-wordmark.svg", wordmark(mark));

	// SVG images cannot fetch external artwork. Inline the same loop inside
	// the reserved tile, leaving the illustration's other artwork untouched.
	for (const service of ["clickup", "linear", "notion", "slack", "superhuman"]) {
		for (const path of [
			`apps/docs/images/switch-from-${service}.svg`,
			`apps/docs/images/switch-from-${service}-cream.svg`,
		]) {
			const file = new URL(`../../${path}`, import.meta.url);
			const source = readFileSync(file, "utf8");
			const slot = /<!-- rox:begin -->[\s\S]*?<!-- rox:end -->/;
			if (!slot.test(source)) throw new Error(`Missing Rox tile in ${path}`);
			const tile = embed(
				mark,
				path.replace(/[^a-z0-9]/g, "-"),
				'x="490" y="50" width="140" height="140"',
			);
			emit(path, source.replace(slot, `<!-- rox:begin -->\n${tile}\n  <!-- rox:end -->`));
		}
	}
}
