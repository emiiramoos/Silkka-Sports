/** En internet (pruebas y definitivo) los videos salen del bucket público site-media; en local, de public/. */
export const bucketMedia = ["hosted", "definitivo"].includes(import.meta.env.MODE);
