# G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

Version actuelle du code : [V2.0.47](docs/releases/v2.0.47.md)

> Un atelier d'IA de bureau multiplateforme développé en interne : apportez vos propres modèles et clés d'API et traitez conversations, compréhension de fichiers, références de connaissances, questions par capture d'écran et tâches d'espace de travail dans un client local d'abord.

[Télécharger le client](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## Pourquoi le choisir

- **Cohérent sur les trois plateformes, entièrement développé en interne** : une expérience unifiée sous Windows / macOS / Linux, avec tray et discussion rapide flottante sous Windows ; les builds macOS sont signés en Developer ID et notariés par Apple, sans être un client existant habillé aux couleurs du projet.
- **Vos modèles et vos données restent sous votre contrôle** : vous apportez votre clé d'API ; passerelle G-LLM, fournisseurs compatibles OpenAI et protocoles natifs Anthropic / Gemini sont pris en charge. Conversations, assistants, bases de connaissances et mémoire sont d'abord stockés en local — aucun contenu de discussions, clés d'API, fichiers, captures d'écran ou bases de connaissances n'est collecté.
- **Assistant d'abord, plus que du chat** : créez ou choisissez des assistants selon le scénario ; l'assistant orchestrateur « Weiwo » répartit les tâches complexes entre plusieurs assistants spécialisés travaillant en parallèle.
- **Un agent d'espace de travail qui agit** : il lit et modifie des fichiers, exécute des scripts et prend le contrôle d'un navigateur supervisé dans les répertoires autorisés ; Windows fournit un bac à sable d'écriture isolé au niveau de l'OS, chaque action est approuvée individuellement et les règles d'autorisation mémorisées sont consultables et révocables.

## À qui il s'adresse / à qui il ne s'adresse pas

- **S'adresse à** : particuliers et équipes qui veulent apporter leurs propres modèles, attachent de l'importance aux données locales et à la vie privée et souhaitent une expérience de bureau cohérente sur les trois plateformes ; et entreprises ayant besoin de marque blanche, d'OEM ou de déploiement privé (voir la [licence commerciale](./COMMERCIAL_LICENSE.md)).
- **Ne s'adresse pas à** : ceux qui attendent zéro configuration et un service de chat hébergé d'un fournisseur unique — ce projet exige d'apporter votre propre fournisseur de modèles et votre clé d'API.

## Licence et versions

Depuis la V1.1.0, le projet est sous [BUSL-1.1](./LICENSE) : usage personnel et usage professionnel interne gratuits ; marque blanche, OEM, revente, distribution par des concurrents et fourniture de services hébergés ou de gestion à des tiers exigent une [licence commerciale](./COMMERCIAL_LICENSE.md). La date de bascule de chaque version est définie par le fichier `LICENSE` qui l'accompagne. La version publique actuelle du Microsoft Store est la V2.0.46 (la V2.0.47 est en certification) ; voir la [page Store](https://apps.microsoft.com/detail/9MVD547V4ZN9).

## Fonctionnalités principales

- Assistants spécialisés avec modèles, Skills, outils et assistants collaborateurs configurables.
- Lecture, modification et création de fichiers dans les dossiers autorisés, avec suivi visible des opérations.
- Mode objectif autonome pour planifier, utiliser des outils, travailler en continu et vérifier les livrables.
- Compatibilité avec les API OpenAI-compatible dans le cloud, en local et sur le réseau LAN.
- Recherche web, modèles de génération d’images, base de connaissances, chat rapide et statistiques locales.
- Les conversations, réglages et données de travail sont stockés localement par défaut.

## Installation

Téléchargez la version adaptée à votre système depuis la [page de téléchargement](https://llm.gprophet.com/download) ou les [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases).

## Documentation et licence

Pour la documentation complète et régulièrement mise à jour, consultez le [README chinois](./README.md) ou le [README anglais](./README.en-US.md). À partir de V1.1.0, le projet utilise BUSL-1.1 ; la date de conversion figure dans le fichier `LICENSE` de chaque version. V1.0.10 et les versions antérieures restent sous AGPL-3.0-only selon leurs tags.
