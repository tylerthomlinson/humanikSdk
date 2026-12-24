# faces

The faces of the Humanik console, so a huma, a person and a group look the same in your app as on
the console's command page (since 0.6.0, 2026-12-23). Every face comes from an id: nothing is stored,
and the same id draws the same face everywhere.

| File | Role |
| --- | --- |
| `GroupAvatar.tsx` | Entry: a group as up to three member faces, humi first (the console's `ChatAvatar` cluster) |
| `HumaAvatar.tsx` | A huma's face and its state ring. COPIED from hos-frontend `components/huma/HumaAvatar.tsx` |
| `PersonAvatar.tsx` | A person's face, or their photo. COPIED from hos-frontend `components/huma/PersonAvatar.tsx` |
| `shapes.ts` | The huma body shapes. COPIED from hos-frontend `components/huma/shapes.ts` |
| `activity.ts` | The `HumaActivity` type (what a working huma is doing). COPIED, type only |
| `faceStyles.ts` | The faces' animation CSS, from hos-frontend `globals.css`, added to the page once |

**Copies, not new parts.** To change how a face looks, change the hos-frontend original first, push
it there, then copy it again. The only local differences are written in each file's header:
inline styles instead of Tailwind classes, colour fallbacks for apps that do not define the
console's variables, and `!` on array reads for this package's `noUncheckedIndexedAccess`.

**Styles.** The faces animate with CSS classes (`huma-glance`, `huma-halo-spin` and others). The
first face to render in the browser adds them to the page as `<style id="humanik-face-styles">`.
Nothing is added during server rendering, and motion stops under `prefers-reduced-motion`.
