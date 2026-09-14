# Vérification sans plafond visible

## Modifications
- Charger les résultats du vérificateur par pages successives afin de dépasser la limite de 1 000 lignes renvoyées à la fois.
- Conserver la même liste cible pendant tous les lots d’un gros import, pas seulement pendant le premier lot.
- Ajouter des filtres indépendants par état et par liste au-dessus des résultats.
- Faire porter l’affichage et l’export CSV sur la sélection filtrée.

## Validation
- Vérifier le typage du projet.
- Tester dans l’aperçu que les filtres changent bien les résultats affichés.
