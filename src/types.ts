export type User = {
  id: string;
  email: string;
  role: "ADMIN" | "USER";
};

export type RecipeStatus = "NOT_MADE" | "TO_DO" | "MADE";

export type Recipe = {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  servings: number | null;
  prepTimeMinutes: number | null;
  cookTimeMinutes: number | null;
  totalTimeMinutes: number | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  status: RecipeStatus;
  tags: string[];
  ingredients: string[];
  steps: string[];
  sourceMarkdown: string | null;
  sourceFile: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RecipeInput = {
  title: string;
  summary: string | null;
  servings: number | null;
  prepTimeMinutes: number | null;
  cookTimeMinutes: number | null;
  totalTimeMinutes?: number | null;
  sourceUrl: string | null;
  tags: string[];
  ingredients: string[];
  steps: string[];
};
