/**
 * URL d'un fichier de `public/`, prefixee par le chemin de base du deploiement.
 *
 * L'application a longtemps ete servie depuis `/webapp/`. Un chemin ecrit en
 * dur comme `/sounds/incoming_ring.mp3` pointait alors sur la racine du
 * domaine, ou ce fichier n'existait pas : sonde du 31/07/2026 sur
 * alanyavox.com — `/sounds/incoming_ring.mp3` repondait 404 en text/html,
 * `/webapp/sounds/...` repondait 200 en audio/mpeg. Les sons ne jouaient donc
 * jamais en production, alors qu'ils marchaient en developpement.
 *
 * Depuis le 13/12/2026 la base EST `/`, et un chemin absolu fonctionnerait par
 * accident. Cette aide reste la regle : elle est ce qui permettra de redeplacer
 * l'application sous un prefixe sans rendre les sons muets une seconde fois.
 *
 * `import.meta.env.BASE_URL` porte exactement ce prefixe, avec sa barre finale,
 * et vaut `/` en developpement : le meme code marche des deux cotes.
 */
export function publicAsset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`
}
