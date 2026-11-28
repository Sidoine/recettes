CREATE TYPE "RecipeStatus" AS ENUM ('NOT_MADE', 'TO_DO', 'MADE');

ALTER TABLE "Recipe"
ADD COLUMN "status" "RecipeStatus" NOT NULL DEFAULT 'NOT_MADE';
