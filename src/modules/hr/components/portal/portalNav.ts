// The portal's map: five groups across the top, a few views inside the bigger
// ones. Career first. The Social group (wall, friends) was removed 2026-12-04
// with the whole social network; its About and Timeline views live under Me.
// Keys are what `?tab=&view=` carry — an old `?tab=social` link lands on Overview.

export const GROUPS = ["overview", "work", "leave", "pay", "me"] as const;
export type Group = (typeof GROUPS)[number];

export const VIEWS: Record<Group, readonly string[]> = {
    overview: [],
    work: ["attendance", "activity", "penalties"],
    leave: [],
    pay: ["payslips", "salary", "money", "target"],
    me: ["job", "personal", "id card", "profile", "about", "timeline", "security"],
};

export interface PortalNav {
    group: Group;
    view: string | null;
    go: (group: Group, view?: string) => void;
}
