"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Check } from "lucide-react";
import MobileHeader from "@/modules/mobile/components/MobileHeader";
import ShopRemoteImage from "@/modules/external/shop/ShopRemoteImage";
import PortalProfileSwitch from "@/modules/external/portal/PortalProfileSwitch";
import CartPrice, { CartPriceFailed } from "@/modules/external/shop/CartPrice";
import { CheckoutDelivery, CheckoutPayment, CheckoutPrices, CheckoutSavings } from "@/modules/external/shop/CheckoutParts";
import CheckoutAddressPicker from "@/modules/external/shop/CheckoutAddressPicker";
import AddressForm from "@/shared/components/address/AddressForm";
import { formatAddress } from "@/shared/lib/address/address";
import { useShopCheckout } from "@/modules/external/shop/useShopCheckout";
import { APP, appLoginPath } from "@/modules/external/shopApp/appPaths";
import { formatRupeesFromPaise } from "@/shared/lib/format/moneyInr";

const STEPS = ["Address", "Delivery", "Summary"] as const;

/**
 * The app's checkout, one step per screen as in Flipkart: Address → Delivery
 * & payment → Summary, with a progress line on top and one big button at the
 * bottom. Every rule — pincode lookup, local delivery areas, courier quote,
 * payment rails, level / coupon / points, placing the order — comes from
 * useShopCheckout, the same hook as the website checkout. The phone's own
 * pickers (select) for state and area: native, and no typing.
 */
export default function AppCheckout() {
    const router = useRouter();
    const { data: session, status } = useSession();
    const isCustomer = (session?.user as { kind?: string } | undefined)?.kind === "customer";
    const c = useShopCheckout({ onPlaced: (id) => router.replace(`${APP}/order/${id}`) });
    const [step, setStep] = useState(0);

    const back = () => (step > 0 ? setStep(step - 1) : router.back());

    // Nobody signed in, or a staff sign-in: the order needs a customer.
    if (status !== "loading" && !isCustomer) {
        return (
            <>
                <MobileHeader title="Checkout" back={back} />
                <div className="space-y-4 px-6 py-16 text-center">
                    <p className="text-lg font-semibold">Sign in to place your order</p>
                    <p className="text-sm text-muted-foreground">Your bill and order go to your account, so we need to know who you are.</p>
                    <Link href={appLoginPath(`${APP}/checkout`)} className="inline-block rounded-xl bg-primary px-6 py-3 text-[15px] font-semibold text-primary-foreground">
                        Sign in
                    </Link>
                </div>
            </>
        );
    }
    if (c.lines.length === 0) {
        return (
            <>
                <MobileHeader title="Checkout" back={back} />
                <div className="space-y-4 px-6 py-16 text-center">
                    <p className="text-base">Your cart is empty.</p>
                    <Link href={APP} className="text-sm font-medium text-primary">
                        Continue shopping
                    </Link>
                </div>
            </>
        );
    }

    const canNext = step === 0 ? !!c.addressComplete && !!c.activeAccountId : step === 1 ? !!c.selected && c.hasRail : c.canPlace;
    const a = c.address;

    return (
        <>
            <MobileHeader title="Checkout" back={back} />
            {/* Progress: three dots joined by a line, done steps ticked. */}
            <ol className="flex items-center gap-2 border-b bg-background px-6 py-3">
                {STEPS.map((s, i) => (
                    <li key={s} className="flex flex-1 items-center gap-2 last:flex-none">
                        <span
                            className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                                i < step ? "bg-primary text-primary-foreground" : i === step ? "border-2 border-primary text-primary" : "border text-muted-foreground"
                            }`}
                        >
                            {i < step ? <Check className="size-3.5" /> : i + 1}
                        </span>
                        <span className={`text-xs ${i === step ? "font-semibold" : "text-muted-foreground"}`}>{s}</span>
                        {i < STEPS.length - 1 && <span className={`h-px flex-1 ${i < step ? "bg-primary" : "bg-border"}`} />}
                    </li>
                ))}
            </ol>

            <div className="flex-1 space-y-4 px-4 py-4">
                {step === 0 && (
                    <>
                        <section className="flex items-center justify-between gap-3 rounded-xl border bg-background p-3">
                            <div className="min-w-0">
                                <p className="text-sm font-medium">Bill to</p>
                                <p className="text-xs text-muted-foreground">The order and its bill go to this profile.</p>
                            </div>
                            <PortalProfileSwitch />
                        </section>
                        <CheckoutAddressPicker c={c} />
                        {c.addressOpen && (
                            <section className="rounded-xl border bg-background p-3">
                                <AddressForm
                                    value={a}
                                    onChange={c.setAddress}
                                    showRecipient
                                    showLabelChips={false}
                                />
                            </section>
                        )}
                    </>
                )}

                {step === 1 && (
                    <>
                        <CheckoutDelivery c={c} />
                        <CheckoutPayment c={c} />
                    </>
                )}

                {step === 2 && (
                    <>
                        <section className="rounded-xl border bg-background p-3 text-sm">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="font-medium">Deliver to {a.name}</p>
                                    <p className="text-muted-foreground">{formatAddress(a)}</p>
                                    <p className="text-muted-foreground">{a.phone}</p>
                                </div>
                                <button type="button" onClick={() => setStep(0)} className="shrink-0 text-sm font-medium text-primary">
                                    Change
                                </button>
                            </div>
                        </section>
                        <ul className="divide-y rounded-xl border bg-background">
                            {c.lines.map((l) => {
                                const p = c.byId.get(l.productId);
                                return (
                                    <li key={l.productId} className="flex gap-3 p-3">
                                        <span className="relative size-14 shrink-0 overflow-hidden rounded-lg border bg-white">
                                            <ShopRemoteImage src={p?.galleryUrls[0] ?? p?.imageUrl} alt="" fill sizes="56px" frame="square" className="object-contain" />
                                        </span>
                                        <span className="min-w-0 flex-1 text-sm">
                                            <span className="line-clamp-2">{p?.displayName ?? "…"}</span>
                                            <span className="text-xs text-muted-foreground">Qty {l.quantity}</span>
                                        </span>
                                        <span className="shrink-0 text-sm font-semibold tabular-nums">{p ? formatRupeesFromPaise(p.pricePaise * l.quantity) : ""}</span>
                                    </li>
                                );
                            })}
                        </ul>
                        <CheckoutSavings c={c} />
                        <CheckoutPrices c={c} />
                        {c.pricesFailed && <CartPriceFailed onRetry={c.retryPrices} />}
                        {c.error && <p className="text-sm text-destructive">{c.error}</p>}
                    </>
                )}
            </div>

            {/* The step's one big button, fixed at the bottom. */}
            <div className="h-[calc(4.5rem+env(safe-area-inset-bottom))]" aria-hidden />
            <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom)]">
                <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-2">
                    <div className="min-w-0">
                        <p className="text-lg font-bold leading-tight tabular-nums"><CartPrice paise={step === 0 ? c.total : c.grand} ready={c.priced} /></p>
                        {step === 0 && <p className="text-xs text-muted-foreground">+ delivery</p>}
                    </div>
                    <button
                        type="button"
                        disabled={!canNext}
                        onClick={() => (step < 2 ? setStep(step + 1) : void c.submit())}
                        className="h-12 flex-1 rounded-xl bg-amber-400 text-[15px] font-semibold text-amber-950 active:bg-amber-300 disabled:opacity-50"
                    >
                        {step < 2 ? "Continue" : c.loading ? "Placing order…" : c.isCod ? "Place order" : "Place order & pay"}
                    </button>
                </div>
            </div>
        </>
    );
}
