import { useMemo } from "react";
import { parseBookTextBlocks } from "../lib/formatContent";

export default function FormattedBookText({ text }) {
  const blocks = useMemo(() => parseBookTextBlocks(text), [text]);

  if (blocks.length === 0) {
    return (
      <p className="text-sm text-gray-400">No readable text available.</p>
    );
  }

  return (
    <div className="space-y-5 text-[15px] leading-8 text-gray-700 sm:text-base">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <h3
              key={`heading-${index}`}
              className="border-b border-gray-100 pb-2 text-lg font-bold tracking-tight text-gray-900 sm:text-xl"
            >
              {block.text}
            </h3>
          );
        }

        if (block.type === "list") {
          return (
            <ul key={`list-${index}`} className="space-y-2.5">
              {block.items.map((item, itemIndex) => (
                <li
                  key={`item-${index}-${itemIndex}`}
                  className="flex gap-3 rounded-xl border border-gray-100 bg-gray-50/80 px-4 py-3"
                >
                  <span
                    aria-hidden="true"
                    className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500"
                  />
                  <span className="min-w-0">
                    {item.label && (
                      <strong className="font-semibold text-gray-900 underline decoration-orange-300 decoration-2 underline-offset-4">
                        {item.label}:
                      </strong>
                    )}{" "}
                    {item.text}
                  </span>
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={`paragraph-${index}`} className="text-gray-700">
            {block.text}
          </p>
        );
      })}
    </div>
  );
}
