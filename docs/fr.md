# Raindrop.io

Connectez Gladys à [Raindrop.io](https://raindrop.io), le gestionnaire de
favoris : suivez vos compteurs et vos collections, réagissez à l'ajout d'un
favori, et enregistrez des liens depuis vos scènes ou le tableau de bord.
Gladys parle à l'API cloud de Raindrop.io par Internet.

Développée sans compte Raindrop.io : testée contre un faux serveur fidèle à la
documentation officielle de l'API. Vos retours sont les bienvenus sur le forum
Gladys.

## Prérequis

- Gladys Assistant 5.2 ou plus, avec un accès à Internet.
- Un compte Raindrop.io (gratuit ou Pro).
- Un jeton de test : dans Raindrop.io, ouvrez **Settings → Integrations**,
  cliquez sur **Create new app** (nom libre, par exemple `Gladys`), ouvrez
  l'application et cliquez sur **Create test token**. Le jeton ne donne accès
  qu'à votre propre compte.

## Configuration

1. Ouvrez l'onglet **Configuration** de l'intégration.
2. Collez le **Jeton de test**.
3. **Collections suivies** (facultatif) : les noms des collections qui
   deviennent des appareils, séparés par des virgules (`Non triés, Recettes`),
   majuscules ou minuscules indifféremment. Vide : **Non triés** et vos 30
   premières collections.
4. **Lire Raindrop.io toutes les** : 15 (par défaut), 30 ou 60 minutes. Les
   nouveaux favoris sont annoncés à la lecture suivante.
5. **Langue des noms et messages** fixe les noms des fonctionnalités (figés à
   l'ajout d'un appareil) et les textes de l'intégration. Français par défaut.
6. Enregistrez, puis utilisez **Tester la connexion** : elle affiche votre nom,
   le nombre de favoris et de collections, et les collections suivies
   introuvables.
7. Dans l'onglet **Découverte**, ajoutez les appareils voulus.

## Appareils

**Raindrop.io** (votre compte) :

| Fonctionnalité    | Valeur                                       |
| ----------------- | -------------------------------------------- |
| Favoris           | nombre de favoris, corbeille exceptée        |
| Favoris non triés | favoris dans **Non triés**, encore à classer |
| Dernier favori    | titre du favori le plus récent, ou « Aucun » |

**Raindrop.io · _collection_** (une par collection suivie, **Non triés**
comprise) :

| Fonctionnalité | Valeur                                                        |
| -------------- | ------------------------------------------------------------- |
| Favoris        | nombre de favoris de la collection                            |
| Dernier favori | titre du favori le plus récent de la collection, ou « Aucun » |

Les compteurs gardent leur historique : un graphique montre l'évolution de
votre liste de lecture.

## Widget du tableau de bord

**Raindrop.io** : les compteurs, les six favoris les plus récents et un bouton
**Enregistrer un lien**. Dans les réglages du widget, **Collection** n'affiche
qu'une collection (son nom dans Gladys, son compteur et ses derniers favoris) ;
**Afficher les compteurs** et **Afficher le bouton Enregistrer** masquent ces
blocs. Touchez un favori pour lire sa description et ouvrir le lien.
**Enregistrer un lien** ouvre un formulaire : un lien et des tags (séparés par
des virgules) ; le lien est enregistré dans la collection du widget, sinon
dans **Non triés**.

## Déclencheurs de scène

- **Nouveau favori Raindrop.io** : un favori est ajouté à Raindrop.io, depuis
  l'extension du navigateur, l'application mobile ou l'application web. Le
  filtre **Collection** ne garde qu'une collection (les collections ajoutées
  comme appareils sont proposées) ; vide, toute collection. Les favoris
  enregistrés par cette intégration ne sont pas annoncés.

Variables : **Titre**, **Lien**, **Site**, **Description**, **Tags** (séparés
par des virgules), **Collection** (son nom) et **Identifiant du favori**.

La première lecture après l'installation est silencieuse : les favoris déjà
présents ne sont pas annoncés. Dix événements au plus sont envoyés par
lecture ; les autres sont comptés comme vus.

## Actions de scène

- **Enregistrer un lien dans Raindrop.io** : **Lien** (obligatoire), et en
  option **Titre** (vide : Raindrop.io lit le titre de la page),
  **Collection** (le nom d'une collection existante ; vide : **Non triés**) et
  **Tags** (séparés par des virgules). Renvoie **Identifiant du favori**,
  **Titre** et **Déjà enregistré** : un lien déjà présent dans Raindrop.io est
  laissé tel quel, sans doublon.
- **Lire les derniers favoris Raindrop.io** : **Collection** (vide : toutes
  les collections) et **Nombre de favoris** (1, 3, 5 ou 10). Renvoie le
  **Nombre de favoris lus**, les **Favoris, un par ligne** (titre et lien), et
  le **Titre** et l'**Adresse du favori le plus récent**, à placer dans un
  message.

Un échec (pas de lien, collection inconnue, rien à lire, jeton refusé)
s'affiche en rouge dans les journaux de la scène. Sans nombre de favoris, 5
sont lus.

## Exemples de scènes

- **Clips de caméra** : une intégration de caméra qui donne le lien de ses
  clips (Frigate, Shinobi…) envoie son déclencheur → **Enregistrer un lien dans
  Raindrop.io** avec ce lien, collection `Caméra`, tag `sonnette`.
- **Revue du matin** : chaque jour à 8 h → **Lire les derniers favoris
  Raindrop.io** de `À lire`, 3 favoris → envoyer un message avec **Favoris, un
  par ligne**.
- **Boîte à trier** : chaque dimanche à 10 h → continuer seulement si **Favoris
  non triés** dépasse 20 → envoyer un message « Il est temps de trier
  Raindrop.io ».
- **Nouvelle recette** : déclencheur **Nouveau favori Raindrop.io**, collection
  `Recettes` → envoyer un message « Nouvelle recette :
  {{triggerEvent.data.title}} {{triggerEvent.data.url}} ».

## Dépannage

- **« Raindrop.io a refusé le jeton »** : le jeton a été supprimé ou mal
  recopié. Dans Raindrop.io → Settings → Integrations, ouvrez votre application
  et créez un nouveau jeton de test.
- **« Raindrop.io limite les requêtes »** : l'API autorise 120 requêtes par
  minute et par utilisateur, partagées avec vos autres applications
  Raindrop.io. L'intégration attend le délai donné par Raindrop.io, puis relit
  d'elle-même.
- **« Raindrop.io ne répond pas »** : vérifiez que Gladys accède à Internet.
- **« Aucune collection … dans Raindrop.io »** : le nom de collection de
  l'action de scène doit correspondre à une collection existante. Créez-la
  d'abord dans Raindrop.io.
- Pour plus de détails dans les journaux de l'intégration, réglez
  `LOG_LEVEL=debug`.

## Limites

- Un seul compte Raindrop.io : celui du jeton.
- Le déclencheur part à la lecture suivante (15 minutes par défaut), pas
  instantanément : l'API de Raindrop.io ne pousse rien.
- Une lecture coûte cinq requêtes, plus une par appareil de collection ajouté
  dont le compteur a changé et dont le favori le plus récent n'est pas parmi
  les 50 plus récents du compte : très loin des 120 requêtes par minute de
  l'API.
- L'intégration ne supprime, ne déplace ni ne modifie jamais un favori.
- Sans lien avec Raindrop.io.
