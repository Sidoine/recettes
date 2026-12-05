import { Fragment, startTransition, useDeferredValue, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cycleRecipeStatus, fetchRecipeBySlug, fetchRecipes } from "./api";
import { useAuth } from "./AuthContext";
import type { Recipe, RecipeStatus } from "./types";

const recipeStatusLabels: Record<RecipeStatus, string> = {
  NOT_MADE: "Non faite",
  TO_DO: "À faire",
  MADE: "Faite",
};

const recipeStatusOrder: RecipeStatus[] = ["NOT_MADE", "TO_DO", "MADE"];

function renderStepText(step: string) {
  return step.split(/(\*\*.+?\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part,
  );
}

function nextRecipeStatus(status: RecipeStatus): RecipeStatus {
  const currentIndex = recipeStatusOrder.indexOf(status);
  return recipeStatusOrder[(currentIndex + 1) % recipeStatusOrder.length];
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function App() {
  const navigate = useNavigate();
  const { slug } = useParams<{ slug?: string }>();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [displayedServings, setDisplayedServings] = useState<number | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingRecipe, setLoadingRecipe] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const deferredSearch = useDeferredValue(search);
  const currentServings = displayedServings ?? selectedRecipe?.servings ?? null;
  const recipesForList = recipes
    .map((recipe, index) => ({ recipe, index }))
    .sort((first, second) => {
      const statusPriority = Number(second.recipe.status === "TO_DO") - Number(first.recipe.status === "TO_DO");
      return statusPriority || first.index - second.index;
    })
    .map(({ recipe }) => recipe);

  function setServingsWithBounds(nextValue: number | null): void {
    if (nextValue === null || Number.isNaN(nextValue)) {
      setDisplayedServings(null);
      return;
    }

    setDisplayedServings(Math.max(0.5, Math.round(nextValue * 2) / 2));
  }

  async function handleCycleStatus(): Promise<void> {
    if (!selectedRecipe || !user || statusUpdating) return;

    setStatusUpdating(true);
    setErrorMessage(null);
    try {
      const updatedRecipe = await cycleRecipeStatus(selectedRecipe.id);
      setSelectedRecipe(updatedRecipe);
      setRecipes((currentRecipes) =>
        currentRecipes.map((recipe) =>
          recipe.id === updatedRecipe.id
            ? { ...recipe, status: updatedRecipe.status, updatedAt: updatedRecipe.updatedAt }
            : recipe,
        ),
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Mise à jour du statut impossible.",
      );
    } finally {
      setStatusUpdating(false);
    }
  }

  // Fonction pour adapter les quantités d'ingrédients en fonction des portions
  function scaleIngredient(ingredient: string, ratio: number): string {
    if (ratio === 1) return ingredient;

    // Cherche un nombre au début (entier ou décimal)
    const match = ingredient.match(/^([\d.,]+)\s*(.*)$/);
    if (!match) return ingredient;

    const [, quantityStr, rest] = match;
    const quantity = parseFloat(quantityStr.replace(",", "."));

    if (isNaN(quantity)) return ingredient;

    const scaledQuantity = quantity * ratio;
    const formatted =
      scaledQuantity % 1 === 0
        ? Math.round(scaledQuantity).toString()
        : scaledQuantity
            .toFixed(2)
            .replace(/0+$/, "")
            .replace(/\.$/, "")
            .replace(".", ",");

    return `${formatted} ${rest}`;
  }

  useEffect(() => {
    let cancelled = false;

    async function loadRecipes() {
      setLoadingList(true);
      setErrorMessage(null);

      try {
        const nextRecipes = await fetchRecipes(deferredSearch);
        if (cancelled) {
          return;
        }

        setRecipes(nextRecipes);

        if (!nextRecipes.length) {
          setSelectedRecipe(null);
          if (slug) {
            startTransition(() => {
              navigate("/", { replace: true });
            });
          }
          return;
        }

        const matchingRecipe = slug
          ? nextRecipes.find((recipe) => recipe.slug === slug)
          : null;

        if (!matchingRecipe) {
          startTransition(() => {
            navigate(`/recettes/${nextRecipes[0].slug}`, { replace: true });
          });
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : "Chargement impossible.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingList(false);
        }
      }
    }

    void loadRecipes();

    return () => {
      cancelled = true;
    };
  }, [deferredSearch, navigate, slug]);

  useEffect(() => {
    if (!slug) {
      setSelectedRecipe(null);
      setDisplayedServings(null);
      return;
    }

    let cancelled = false;

    async function loadRecipe() {
      setLoadingRecipe(true);
      setErrorMessage(null);

      try {
        const recipe = await fetchRecipeBySlug(slug);
        if (!cancelled) {
          setSelectedRecipe(recipe);
          setDisplayedServings(recipe.servings ?? null);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : "Chargement impossible.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingRecipe(false);
        }
      }
    }

    void loadRecipe();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  return (
    <>
      <button
        className={`drawer-toggle-fixed ${drawerOpen ? "open" : ""}`}
        onClick={() => setDrawerOpen(!drawerOpen)}
        aria-label="Ouvrir le menu"
      >
        ☰
      </button>
      <div className="shell">
        <header className="hero">
          <div>
            <p className="eyebrow">Cuisine familiale</p>
          </div>
        </header>

        {errorMessage && (
          <div className="notice notice-error">{errorMessage}</div>
        )}

        <div
          className={`drawer-overlay ${drawerOpen ? "open" : ""}`}
          onClick={() => setDrawerOpen(false)}
        />

        <main className="layout">
          <section
            className={`panel list-panel drawer ${drawerOpen ? "open" : ""}`}
          >
            <div className="panel-header">
              <div className="drawer-header">
                <h2>Consulter</h2>
                <button
                  className="drawer-close"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Fermer le menu"
                >
                  ✕
                </button>
              </div>
              {isAdmin && (
                <Link
                  className="action-link action-link-compact"
                  to="/ajouter-recette"
                >
                  + Ajouter une recette
                </Link>
              )}
              <Link className="account-link" to="/connexion">
                {user ? `👤 ${user.email}` : "Se connecter"}
              </Link>
              <input
                className="search-input"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Chercher une recette"
              />
            </div>

            <div className="recipe-list" aria-busy={loadingList}>
              {loadingList && <p className="muted">Chargement de la liste…</p>}
              {!loadingList && !recipes.length && (
                <p className="muted">Aucune recette trouvée.</p>
              )}
              {recipesForList.map((recipe) => (
                <Link
                  key={recipe.id}
                  className={`recipe-list-item ${recipe.slug === slug ? "active" : ""}`}
                  to={`/recettes/${recipe.slug}`}
                >
                  <strong>{recipe.title}</strong>
                  <span>
                    {recipe.summary ||
                      `${recipe.ingredients.length} ingrédients`}
                  </span>
                  <span className={`recipe-status-label status-${recipe.status.toLowerCase()}`}>
                    {recipeStatusLabels[recipe.status]}
                  </span>
                </Link>
              ))}
            </div>
          </section>

          <section className="panel detail-panel">
            <div className="panel-header">
              <h2>Détail</h2>
              <div className="detail-actions">
                {selectedRecipe && (
                  <button
                    className={`recipe-status-button status-${selectedRecipe.status.toLowerCase()}`}
                    type="button"
                    disabled={!user || statusUpdating}
                    title={
                      user
                        ? `Cliquer pour passer à « ${recipeStatusLabels[nextRecipeStatus(selectedRecipe.status)]} »`
                        : "Connectez-vous pour modifier le statut"
                    }
                    aria-label={`Statut : ${recipeStatusLabels[selectedRecipe.status]}. ${user ? `Cliquer pour passer à ${recipeStatusLabels[nextRecipeStatus(selectedRecipe.status)]}.` : "Connectez-vous pour le modifier."}`}
                    onClick={() => void handleCycleStatus()}
                  >
                    {statusUpdating ? "Mise à jour…" : recipeStatusLabels[selectedRecipe.status]}
                  </button>
                )}
                {selectedRecipe && (
                  <button
                    className="action-link action-link-compact print-button"
                    type="button"
                    onClick={() => window.print()}
                  >
                    Imprimer
                  </button>
                )}
                {isAdmin && selectedRecipe && (
                  <Link
                    className="action-link action-link-compact"
                    to={`/recettes/${selectedRecipe.slug}/modifier`}
                  >
                    Modifier
                  </Link>
                )}
              </div>
            </div>
            {selectedRecipe && (
              <p className="timestamp" style={{ marginBottom: "16px" }}>
                Mis à jour le {formatDate(selectedRecipe.updatedAt)}
              </p>
            )}

            {loadingRecipe && (
              <p className="muted">Chargement de la recette…</p>
            )}

            {!loadingRecipe && !selectedRecipe && (
              <p className="muted">
                Sélectionnez une recette pour la consulter.
              </p>
            )}

            {!loadingRecipe && selectedRecipe && (
              <article className="recipe-card">
                {selectedRecipe.imageUrl && (
                  <img
                    className="recipe-image"
                    src={selectedRecipe.imageUrl}
                    alt={`Photo de ${selectedRecipe.title}`}
                  />
                )}
                <div className="recipe-heading">
                  <div>
                    <p className="eyebrow">{selectedRecipe.slug}</p>
                    <h3>{selectedRecipe.title}</h3>
                    {selectedRecipe.summary && (
                      <p className="summary">{selectedRecipe.summary}</p>
                    )}
                    {selectedRecipe.sourceUrl && (
                      <a
                        className="source-link"
                        href={selectedRecipe.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Voir la recette d’origine ↗
                      </a>
                    )}
                  </div>
                  <div className="meta-grid">
                    <div>
                      <span>Portions</span>
                      {selectedRecipe.servings ? (
                        <div className="portions-control">
                          <button
                            type="button"
                            className="portions-step"
                            onClick={() =>
                              setServingsWithBounds(
                                (currentServings ?? selectedRecipe.servings) -
                                  0.5,
                              )
                            }
                            aria-label="Réduire le nombre de portions"
                            title="Réduire les portions"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={currentServings}
                            onChange={(event) =>
                              setServingsWithBounds(
                                event.target.value
                                  ? Number(event.target.value)
                                  : null,
                              )
                            }
                          />
                          <button
                            type="button"
                            className="portions-step"
                            onClick={() =>
                              setServingsWithBounds(
                                (currentServings ?? selectedRecipe.servings) +
                                  0.5,
                              )
                            }
                            aria-label="Augmenter le nombre de portions"
                            title="Augmenter les portions"
                          >
                            +
                          </button>
                          {displayedServings !== selectedRecipe.servings && (
                            <button
                              type="button"
                              className="reset-portions"
                              onClick={() =>
                                setDisplayedServings(selectedRecipe.servings)
                              }
                              title="Réinitialiser aux portions originales"
                            >
                              ↺
                            </button>
                          )}
                        </div>
                      ) : (
                        <strong>-</strong>
                      )}
                    </div>
                    <div>
                      <span>Préparation</span>
                      <strong>
                        {selectedRecipe.prepTimeMinutes
                          ? `${selectedRecipe.prepTimeMinutes} min`
                          : "-"}
                      </strong>
                    </div>
                    <div>
                      <span>Cuisson</span>
                      <strong>
                        {selectedRecipe.cookTimeMinutes
                          ? `${selectedRecipe.cookTimeMinutes} min`
                          : "-"}
                      </strong>
                    </div>
                    <div>
                      <span>Total</span>
                      <strong>
                        {selectedRecipe.totalTimeMinutes
                          ? `${selectedRecipe.totalTimeMinutes} min`
                          : "-"}
                      </strong>
                    </div>
                  </div>
                </div>

                {selectedRecipe.tags.length > 0 && (
                  <div className="recipe-tags" aria-label="Tags de la recette">
                    {selectedRecipe.tags.map((tag) => (
                      <span className="recipe-tag" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="recipe-columns">
                  <section>
                    <h4>Ingrédients</h4>
                    <ul>
                      {selectedRecipe.ingredients.map((ingredient, index) => {
                        const kitchenPrefix = "Dans votre cuisine : ";
                        const isKitchenIngredient = ingredient.startsWith(kitchenPrefix);
                        const firstKitchenIngredient = selectedRecipe.ingredients.findIndex((item) =>
                          item.startsWith(kitchenPrefix),
                        );
                        const category = isKitchenIngredient && index === firstKitchenIngredient ? (
                          <li className="ingredient-category" key={`${selectedRecipe.id}-ingredient-category`}>
                            Ingrédients dans votre cuisine
                          </li>
                        ) : null;
                        const visibleIngredient = isKitchenIngredient
                          ? ingredient.slice(kitchenPrefix.length)
                          : ingredient;
                        const ratio =
                          displayedServings && selectedRecipe.servings
                            ? displayedServings / selectedRecipe.servings
                            : 1;
                        return (
                          <Fragment key={`${selectedRecipe.id}-ingredient-${index}`}>
                            {category}
                            <li>
                              {scaleIngredient(visibleIngredient, ratio)}
                            </li>
                          </Fragment>
                        );
                      })}
                    </ul>
                  </section>

                  <section>
                    <h4>Étapes</h4>
                    <ol>
                      {selectedRecipe.steps.map((step, index) => (
                        <li key={`${selectedRecipe.id}-step-${index}`}>
                          {renderStepText(step)}
                        </li>
                      ))}
                    </ol>
                  </section>
                </div>
              </article>
            )}
          </section>
        </main>
      </div>
    </>
  );
}
