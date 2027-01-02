/** How to read a chart, in words that fit the device: nobody hovers on a phone. */
export function Hint({ hover, touch }: { hover: string; touch: string }) {
  return (
    <>
      <span className="[@media(hover:none)]:hidden">{hover}</span>
      <span className="hidden [@media(hover:none)]:inline">{touch}</span>
    </>
  );
}
