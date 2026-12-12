# Approved home-hero tagline preview

The only runtime change is HomeHero.tsx: approved supporting text, its small contrast backing/typography and the hero's accessible spoken label. Headline, photo/gradient, header/logo, activity-ring data behavior, navigation and all program functionality are unchanged.

These are **source-rendered Chrome emulation previews, not physical iPhone screenshots**. The existing Hero and ActivityRings JSX/styles are rendered with unavailable health readings and existing default goals500kcal/30min/12hr. No owner health data or authenticated session was accessed. The photograph is the exact existing HOME_HERO_PHOTO URL; no new graphic was generated or purchased.

At320/375/390/430px the tagline is one line, with no clipped text or horizontal overflow. Text scaling remains enabled in the app; no fixed-line truncation was added. Physical iPhone/Dynamic Type acceptance is not claimed.

- [390px preview](home-hero-390.png)
- [320px preview](home-hero-320.png)
- [375px preview](home-hero-375.png)
- [430px preview](home-hero-430.png)
- [Self-contained HTML](home-hero-preview.html)
- [Measured checks and source hash](validation.json)

Reproduce from mobile-app: `node scripts/preview-home-hero.mjs`. Uses existing dependencies and a temporary isolated Chrome profile; starts no Metro, touches no owner Chrome profile, and terminates only its own preview browser. The fixed preview fixtures do not perform health/auth/storage/provider calls. No native rebuild, app reinstall, upload or Production change.
