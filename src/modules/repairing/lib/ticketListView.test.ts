import { test } from "node:test";
import assert from "node:assert/strict";
import { movingFiltersWhere, searchedTicketId, staysOnList } from "./ticketListView";

const row = (isTerminal: boolean, over: Partial<{ status: string; priority: string; isWarranty: boolean }> = {}) =>
    ({ status: "S2", priority: "MEDIUM", isWarranty: false, ...over, ticketStatus: { isTerminal } });

test("closed tickets are off the list by default, on both sides", () => {
    assert.equal(staysOnList(row(true), { closed: "hide" }), false);
    assert.equal(staysOnList(row(false), { closed: "hide" }), true);
    assert.deepEqual(movingFiltersWhere({ closed: "hide" }), { ticketStatus: { isTerminal: false } });
});

test("the tick, a search or a picked status still finds them", () => {
    for (const f of [{}, { closed: "hide", search: "hp" }, { closed: "hide", status: "S7" }]) {
        assert.equal(staysOnList(row(true, { status: "S7" }), f), true);
        assert.equal("ticketStatus" in movingFiltersWhere(f), false);
    }
});

test("a row that left the picked status, priority or warranty goes", () => {
    assert.equal(staysOnList(row(false), { status: "S3" }), false);
    assert.equal(staysOnList(row(false), { priority: "HIGH" }), false);
    assert.equal(staysOnList(row(false), { warranty: "warranty" }), false);
    assert.equal(staysOnList(row(false, { isWarranty: true }), { warranty: "non_warranty" }), false);
});

test("a search is a row id only when it can be one", () => {
    assert.equal(searchedTicketId("211"), 211);
    assert.equal(searchedTicketId("#211"), 211);
    assert.equal(searchedTicketId("9876543210"), null);
    assert.equal(searchedTicketId("RT-12"), null);
});
