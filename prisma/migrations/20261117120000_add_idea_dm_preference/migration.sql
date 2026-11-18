CREATE TABLE "IdeaDmPreference" (
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdeaDmPreference_pkey" PRIMARY KEY ("userId")
);
