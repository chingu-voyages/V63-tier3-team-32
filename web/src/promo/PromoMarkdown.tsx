import Markdown from "react-markdown";

const ALLOWED_ELEMENTS = [
	"p",
	"strong",
	"em",
	"ul",
	"ol",
	"li",
	"a",
	"br",
] as const;

type PromoMarkdownProps = Readonly<{
	children: string;
}>;

export function PromoMarkdown({ children }: PromoMarkdownProps) {
	return (
		<div className="space-y-2 leading-relaxed">
			<Markdown
				allowedElements={[...ALLOWED_ELEMENTS]}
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
				{children}
			</Markdown>
		</div>
	);
}
