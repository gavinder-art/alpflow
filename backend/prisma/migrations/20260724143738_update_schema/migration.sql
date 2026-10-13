/*
  Warnings:

  - You are about to drop the column `ratePerMinute` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `walletAmount` on the `User` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Org" ADD COLUMN     "expiryDate" TIMESTAMP(3),
ADD COLUMN     "ratePerMinute" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
ADD COLUMN     "walletBalance" DOUBLE PRECISION NOT NULL DEFAULT 0.0;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "ratePerMinute",
DROP COLUMN "walletAmount";
