import Markdown from "react-markdown";

const ALLOWED = ["p", "strong", "em", "ul", "ol", "li", "a", "br"] as const;

/** Models sometimes emit the two characters `\` + `n` instead of a line break. */
export function unescapePromoMarkdown(text: string) {
	return text
		.replace(/\\r\\n/g, "\n")
		.replace(/\\n/g, "\n")
		.replace(/\\r/g, "\n");
}

export function PromoMarkdown({ children }: { children: string }) {
	return (
		<div className="space-y-2 leading-relaxed">
			<Markdown
				allowedElements={[...ALLOWED]}
				unwrapDisallowed
				skipHtml
				components={{
					a: ({ href, children: label }) => (
						<a href={href} target="_blank" rel="noopener noreferrer">
							{label}
						</a>
					),
				}}
			>
				{unescapePromoMarkdown(children)}
			</Markdown>
		</div>
	);
}
