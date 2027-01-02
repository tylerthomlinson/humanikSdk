/**
 * A one-line search box no browser or password manager fills. Not an <input>: Chrome offers the
 * saved sign-in email in any lone text field and ignores `autocomplete="off"` (found in the
 * console, hos-frontend components/inputs/FreeTextSearch.tsx). Empty it by giving it a new `key`.
 */

export function SearchBox({ onChange, placeholder }: { onChange: (text: string) => void; placeholder: string }) {
  return (
    <div
      className="hk-search"
      contentEditable
      suppressContentEditableWarning
      role="searchbox"
      tabIndex={0}
      aria-label={placeholder}
      data-placeholder={placeholder}
      spellCheck={false}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault();
      }}
      onPaste={(e) => {
        // Plain text on one line, whatever was copied.
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' '));
      }}
      onInput={(e) => {
        const el = e.currentTarget;
        const text = el.textContent ?? '';
        // A cleared box keeps a <br>, which would hide the placeholder.
        if (!text) el.textContent = '';
        onChange(text);
      }}
    />
  );
}
