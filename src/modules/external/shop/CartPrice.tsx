import { formatRupeesFromPaise } from "@/shared/lib/format/moneyInr";

/** A cart or checkout amount. Until every price is in, a moving grey bar: never ₹0, never half a total. */
export default function CartPrice({ paise, ready }: { paise: number; ready: boolean }) {
    if (ready) return <>{formatRupeesFromPaise(paise)}</>;
    return <span role="status" aria-label="Loading the price" className="inline-block h-[1em] w-16 animate-pulse rounded bg-muted align-middle" />;
}

/** The prices did not come: say so, and let them ask again. */
export function CartPriceFailed({ onRetry }: { onRetry: () => void }) {
    return (
        <p role="alert" className="text-sm text-muted-foreground">
            Could not load the prices.{" "}
            <button type="button" onClick={onRetry} className="font-medium text-primary">
                Try again
            </button>
        </p>
    );
}
