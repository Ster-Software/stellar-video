// Video's icon in the activity bar: its logo (icon.png, the same as in the extension list). A click opens the panel
// (activityBar.command in manifest.json).
const LOGO = new URL('./icon.png', import.meta.url).href;

export default function VideoIcon() {
  return <img src={LOGO} alt="" draggable={false} className="size-5 rounded-[5px] object-cover" />;
}
