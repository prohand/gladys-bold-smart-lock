# Bold Smart Lock

Déverrouillez et verrouillez vos serrures connectées Bold depuis Gladys, suivez leur état et leur batterie, et utilisez-les dans vos scènes et tableaux de bord.

## Prérequis

- Une serrure Bold installée et fonctionnelle dans l'app Bold.
- Un **Bold Connect** près de la serrure : les serrures Bold ne parlent que Bluetooth, Gladys les joint donc via le cloud Bold et le Bold Connect. Sans lui, la serrure apparaît dans Gladys (batterie comprise) mais ne peut pas être ouverte à distance.
- Le droit d'**ouverture à distance** sur la serrure pour votre compte Bold.
- Un **client ID** et un **client secret** d'API fournis par Bold. Bold les donne sur demande à son support (comme pour Home Assistant) : demandez un « accès à l'API OAuth » pour votre usage personnel.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Bold Smart Lock** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur : l'intégration apparaît dans la liste.

## Configuration

1. Ouvrez l'onglet **Configuration** de l'intégration.
2. Cliquez une première fois sur **Connecter**, même sans identifiants : l'état de la connexion affiche alors l'**URI de redirection** de votre Gladys. Donnez-la au support Bold avec votre demande : Bold l'enregistre avec votre client ID.
3. Saisissez le **client ID** et le **client secret** reçus de Bold, puis **enregistrez**.
4. Cliquez sur **Connecter** : la page Bold s'ouvre. Connectez-vous avec votre compte Bold et autorisez Gladys.
5. De retour dans Gladys, l'état indique « connecté » et vos serrures apparaissent dans l'onglet **Découverte** : ajoutez-les.

Autres réglages :

- **Intervalle de rafraîchissement** : fréquence de lecture de la batterie et du Bold Connect (15 minutes par défaut, 5 minutes minimum : Bold limite le nombre de requêtes).
- **Seuil de batterie faible** : niveau sous lequel le déclencheur « Batterie faible d'une serrure Bold » se lance (20 % par défaut).

Le bouton **Tester la connexion Bold** lit tout de suite le cloud Bold et indique combien de serrures il a trouvées, ou pourquoi il a échoué.

## Utilisation

Chaque serrure est un appareil Gladys avec deux fonctionnalités :

- **Serrure** : déverrouillez-la (Gladys demande une ouverture à distance à Bold) et la porte reste ouverte pendant la durée réglée dans l'app Bold, puis se reverrouille seule. Verrouillez-la pour écourter l'ouverture. Bold ne remonte pas la position du pêne : comme dans Home Assistant, l'état vaut « déverrouillée » pendant la durée d'ouverture et « verrouillée » sinon.
- **Batterie** : le niveau de batterie en %, tel que mesuré par la serrure.

Sur les cartes des appareils, le badge indique **cloud** quand un Bold Connect atteint la serrure, **injoignable** sinon, et un point orange quand votre compte n'a pas le droit d'ouvrir la serrure à distance.

## Scènes et tableaux de bord

**Déclencheurs de scène**

- **Batterie faible d'une serrure Bold** : la batterie d'une serrure passe sous le seuil de la configuration. Filtre : la serrure. Variable : `battery_level` (%).
- **Joignabilité d'une serrure Bold changée** : une serrure devient joignable ou injoignable via son Bold Connect. Filtres : la serrure, le nouvel état (joignable, injoignable). Variable : `status` (`online` ou `offline`).

Un redémarrage de l'intégration n'est pas un événement : les déclencheurs se lancent sur un changement constaté entre deux lectures du cloud Bold.

**Actions de scène**

- **Déverrouiller une serrure Bold** : sorties `unlocked` (oui/non), `activation_seconds` et `error` (vide en cas de succès). Un refus de Bold (pas de Bold Connect, trop de requêtes…) n'arrête pas la scène : testez `unlocked` dans les étapes suivantes.
- **Verrouiller une serrure Bold** : sorties `locked` et `error`.
- **Rafraîchir les serrures Bold** : lit tout de suite le cloud ; sorties `lock_count` et `error`.

**Widget de tableau de bord**

Le widget **Serrure Bold** affiche la serrure choisie : son état et sa batterie (en direct), si son Bold Connect est en ligne, le droit d'ouverture à distance, l'état du firmware, et les boutons **Déverrouiller** (avec confirmation) et **Verrouiller**.

## Confidentialité et sécurité

Le client secret et les jetons Bold sont stockés dans la configuration Gladys de l'intégration, jamais écrits dans les logs. L'intégration ne parle qu'à `api.boldsmartlock.com`, en HTTPS.

## Aide

Une question ou un problème ? Demandez sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-bold-smart-lock/issues).
