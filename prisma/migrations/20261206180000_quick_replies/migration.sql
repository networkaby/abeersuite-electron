-- Quick replies (owner, 2026-12-06): saved replies staff drop into the chat box
-- by typing "/" + shortcut, like WhatsApp Business. One shared list for the
-- team, edited at Settings -> Quick Replies. A new table only: nothing to carry.
-- CreateTable
CREATE TABLE "QuickReply" (
    "id" SERIAL NOT NULL,
    "shortcut" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuickReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QuickReply_shortcut_key" ON "QuickReply"("shortcut");

