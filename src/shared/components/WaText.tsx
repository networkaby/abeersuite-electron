/** A WhatsApp message as the customer sees it: `*text*` is bold. */
export default function WaText({ text }: { text: string }) {
    return <>{text.split(/\*([^*\n]+)\*/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</>;
}
