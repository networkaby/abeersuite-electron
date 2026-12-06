import { notFound } from "next/navigation";
import { loadPortalOrders } from "@/modules/external/portal/portalOrders";
import { requireAppCustomer } from "@/modules/external/shopApp/appSession";
import AppOrderView from "@/modules/external/shopApp/AppOrderView";
import TrackPurchaseOnce from "@/modules/external/shop/TrackPurchaseOnce";
import { APP } from "@/modules/external/shopApp/appPaths";
import { getPayableOnlineGateways } from "@/shared/lib/payments/activeOnlineGateway";

/**
 * One order. Read through loadPortalOrders with this customer's id, so only
 * their own order can open here — a typed or guessed number shows "not found".
 * An online order still unpaid gets Pay now (the website's own payment panel).
 */
export default async function CustomerAppOrderPage({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ pay?: string }>;
}) {
    const [{ id }, { pay }] = await Promise.all([params, searchParams]);
    const orderId = Number(id);
    const customerId = await requireAppCustomer(`${APP}/order/${id}`);
    if (!Number.isInteger(orderId) || orderId < 1) notFound();
    const [order] = await loadPortalOrders(customerId, orderId);
    if (!order) notFound();
    // Only what the pay buttons need — never the gateway rows themselves.
    const gateways = order.awaitingPayment
        ? (await getPayableOnlineGateways()).map((g) => ({ provider: g.provider, displayName: g.displayName }))
        : [];
    // Purchase event for GA4 / pixels — same rule as the website's order page: the
    // buyer only, once the order is done (COD placed / online paid), and only a
    // recent one (an old order opened from Orders is not a new sale).
    const doneAt = new Date(order.paidAt ?? order.createdAt).getTime();
    // eslint-disable-next-line react-hooks/purity -- server component, read once per request
    const recent = Date.now() - doneAt < 2 * 24 * 3600 * 1000;
    const sendPurchase = order.placedByMe && !order.awaitingPayment && recent;
    return (
        <>
            {sendPurchase ? (
                <TrackPurchaseOnce orderId={order.id} valuePaise={order.goodsPaise + order.shippingPaise} />
            ) : null}
            <AppOrderView order={order} gateways={gateways} payFailed={pay === "failed"} />
        </>
    );
}
