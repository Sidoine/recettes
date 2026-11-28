import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createRecipe, uploadRecipeImage } from "./api";
import { useAuth } from "./AuthContext";
import type { Recipe } from "./types";

type RecipeFormState = {
  title: string;
  summary: string;
  sourceUrl: string;
  tags: string;
  servings: string;
  prepTimeMinutes: string;
  cookTimeMinutes: string;
  totalTimeMinutes: string;
  ingredients: string;
  steps: string;
};

const initialFormState: RecipeFormState = {
  title: "",
  summary: "",
  sourceUrl: "",
  tags: "",
  servings: "",
  prepTimeMinutes: "",
  cookTimeMinutes: "",
  totalTimeMinutes: "",
  ingredients: "",
  steps: "",
};

function toLineArray(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export default function NewRecipePage() {
  const navigate = useNavigate();
  const { user, authLoading } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [formState, setFormState] = useState<RecipeFormState>(initialFormState);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [createdRecipe, setCreatedRecipe] = useState<Recipe | null>(null);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null);
      return;
    }

    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [imageFile]);

  useEffect(() => {
    if (!authLoading && user?.role !== "ADMIN") {
      navigate("/connexion", { replace: true });
    }
  }, [authLoading, user, navigate]);

  if (authLoading || user?.role !== "ADMIN") return null;

  async function saveRecipe() {
    setSubmitting(true);
    setErrorMessage(null);

    try {
      let recipe = createdRecipe;
      let recipeWasCreated = Boolean(recipe);
      if (!recipe) {
        recipe = await createRecipe({
          title: formState.title.trim(),
          summary: formState.summary.trim() || null,
          sourceUrl: formState.sourceUrl.trim() || null,
          tags: toLineArray(formState.tags),
          servings: formState.servings ? Number(formState.servings) : null,
          prepTimeMinutes: formState.prepTimeMinutes
            ? Number(formState.prepTimeMinutes)
            : null,
          cookTimeMinutes: formState.cookTimeMinutes
            ? Number(formState.cookTimeMinutes)
            : null,
          totalTimeMinutes: formState.totalTimeMinutes ? Number(formState.totalTimeMinutes) : null,
          ingredients: toLineArray(formState.ingredients),
          steps: toLineArray(formState.steps),
        });
        recipeWasCreated = true;
        setCreatedRecipe(recipe);
      }

      if (imageFile && !recipe.imageUrl) {
        recipe = await uploadRecipeImage(recipe.id, imageFile);
        setCreatedRecipe(recipe);
      }

      navigate(`/recettes/${recipe.slug}`);
    } catch (error) {
      setErrorMessage(
        recipeWasCreated
          ? `La recette est enregistrée, mais l’image n’a pas pu être téléversée. ${error instanceof Error ? error.message : "Réessayez."}`
          : error instanceof Error
            ? error.message
            : "Enregistrement impossible.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveRecipe();
  }

  return (
    <div className="shell single-column-shell">
      <header className="hero hero-compact">
        <div>
          <p className="eyebrow">Nouvelle recette</p>
          <h1>Ajouter une recette</h1>
          <p className="hero-copy">
            Créez une nouvelle recette puis consultez-la sur son URL dédiée.
          </p>
          <Link className="action-link action-link-secondary" to="/">
            Retour aux recettes
          </Link>
        </div>
      </header>

      {errorMessage && (
        <div className="notice notice-error">{errorMessage}</div>
      )}

      <section className="panel form-page-panel">
        {createdRecipe ? (
          <div className="recipe-form">
            <p>La recette est créée. Vous pouvez réessayer l’envoi de l’image ou ouvrir la recette.</p>
            <label>
              <span>Choisir une autre image (JPEG, PNG, WebP ou GIF, 8 Mo max.)</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={submitting}
                onChange={(event) =>
                  setImageFile(event.target.files?.[0] || null)
                }
              />
            </label>
            {imagePreview && (
              <img
                className="image-preview"
                src={imagePreview}
                alt="Aperçu de l’image de la recette"
              />
            )}
            {imageFile && !createdRecipe.imageUrl && (
              <button
                className="submit-button"
                type="button"
                disabled={submitting}
                onClick={() => void saveRecipe()}
              >
                {submitting ? "Téléversement…" : "Réessayer l’image"}
              </button>
            )}
            <Link className="action-link action-link-secondary" to={`/recettes/${createdRecipe.slug}`}>
              Ouvrir la recette
            </Link>
          </div>
        ) : (
        <form className="recipe-form" onSubmit={handleSubmit}>
          <label>
            <span>Titre</span>
            <input
              required
              value={formState.title}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  title: event.target.value,
                }))
              }
            />
          </label>

          <label>
            <span>Résumé</span>
            <textarea
              rows={3}
              value={formState.summary}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  summary: event.target.value,
                }))
              }
            />
          </label>

          <label>
            <span>Source (URL de la recette d’origine)</span>
            <input
              type="url"
              value={formState.sourceUrl}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  sourceUrl: event.target.value,
                }))
              }
            />
          </label>

          <label>
            <span>Tags, un par ligne (ex. dessert, végétarien, gâteau)</span>
            <textarea
              rows={3}
              value={formState.tags}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  tags: event.target.value,
                }))
              }
            />
          </label>

          <label>
            <span>Image de la recette (JPEG, PNG, WebP ou GIF, 8 Mo max.)</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(event) =>
                setImageFile(event.target.files?.[0] || null)
              }
            />
          </label>
          {imagePreview && (
            <img className="image-preview" src={imagePreview} alt="Aperçu de l’image de la recette" />
          )}

          <div className="inline-fields">
            <label>
              <span>Portions</span>
              <input
                type="number"
                min="1"
                value={formState.servings}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    servings: event.target.value,
                  }))
                }
              />
            </label>

            <label>
              <span>Préparation</span>
              <input
                type="number"
                min="0"
                value={formState.prepTimeMinutes}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    prepTimeMinutes: event.target.value,
                  }))
                }
              />
            </label>

            <label>
              <span>Cuisson</span>
              <input
                type="number"
                min="0"
                value={formState.cookTimeMinutes}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    cookTimeMinutes: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              <span>Temps total</span>
              <input
                type="number"
                min="0"
                value={formState.totalTimeMinutes}
                onChange={(event) =>
                  setFormState((current) => ({
                    ...current,
                    totalTimeMinutes: event.target.value,
                  }))
                }
              />
            </label>
          </div>

          <label>
            <span>Ingrédients, une ligne par élément</span>
            <textarea
              required
              rows={8}
              value={formState.ingredients}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  ingredients: event.target.value,
                }))
              }
            />
          </label>

          <label>
            <span>Étapes, une ligne par élément</span>
            <textarea
              required
              rows={8}
              value={formState.steps}
              onChange={(event) =>
                setFormState((current) => ({
                  ...current,
                  steps: event.target.value,
                }))
              }
            />
          </label>

          <button className="submit-button" type="submit" disabled={submitting}>
            {submitting ? "Enregistrement…" : "Ajouter la recette"}
          </button>
        </form>
        )}
      </section>
    </div>
  );
}
