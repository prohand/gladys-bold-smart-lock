// -----------------------------------------------------------------------------
// User-facing texts shown by the code (action results, widget toasts,
// connection status), in the four languages of the manifest. Gladys picks the
// user's language from these multi-language objects, `en` as the fallback.
// -----------------------------------------------------------------------------

import { BOLD_ERRORS, BoldError } from './bold.js';

const ERROR_MESSAGES = {
  [BOLD_ERRORS.NOT_CONFIGURED]: {
    en: 'Enter the client ID and client secret Bold gave you, then save.',
    fr: 'Saisissez le client ID et le client secret fournis par Bold, puis enregistrez.',
    de: 'Geben Sie die von Bold erhaltene Client-ID und das Client-Secret ein und speichern Sie.',
    es: 'Introduzca el client ID y el client secret que le dio Bold y guarde.',
  },
  [BOLD_ERRORS.NOT_AUTHORIZED]: {
    en: 'Bold account not connected: click "Connect" in the configuration.',
    fr: 'Compte Bold non connecté : cliquez sur « Connecter » dans la configuration.',
    de: 'Bold-Konto nicht verbunden: Klicken Sie in der Konfiguration auf „Verbinden“.',
    es: 'Cuenta Bold no conectada: haga clic en «Conectar» en la configuración.',
  },
  [BOLD_ERRORS.AUTH_EXPIRED]: {
    en: 'Bold refused the authorization: connect the Bold account again.',
    fr: "Bold a refusé l'autorisation : reconnectez le compte Bold.",
    de: 'Bold hat die Autorisierung abgelehnt: Verbinden Sie das Bold-Konto erneut.',
    es: 'Bold rechazó la autorización: vuelva a conectar la cuenta Bold.',
  },
  [BOLD_ERRORS.TOO_MANY_REQUESTS]: {
    en: 'Too many requests to Bold: wait a little and try again.',
    fr: 'Trop de requêtes envoyées à Bold : patientez un peu et réessayez.',
    de: 'Zu viele Anfragen an Bold: Warten Sie kurz und versuchen Sie es erneut.',
    es: 'Demasiadas solicitudes a Bold: espere un poco y vuelva a intentarlo.',
  },
  [BOLD_ERRORS.GATEWAY_NOT_FOUND]: {
    en: 'No Bold Connect reaches this lock: check that it is plugged in and online.',
    fr: "Aucun Bold Connect n'atteint cette serrure : vérifiez qu'il est branché et en ligne.",
    de: 'Kein Bold Connect erreicht dieses Schloss: Prüfen Sie, ob er eingesteckt und online ist.',
    es: 'Ningún Bold Connect alcanza esta cerradura: compruebe que está enchufado y en línea.',
  },
  [BOLD_ERRORS.FIRMWARE_OUTDATED]: {
    en: 'Update the firmware of the lock in the Bold app to lock it remotely.',
    fr: 'Mettez à jour le firmware de la serrure dans l’app Bold pour la verrouiller à distance.',
    de: 'Aktualisieren Sie die Firmware des Schlosses in der Bold-App, um es aus der Ferne zu verriegeln.',
    es: 'Actualice el firmware de la cerradura en la app Bold para bloquearla a distancia.',
  },
  [BOLD_ERRORS.NO_PERMISSION]: {
    en: 'Your Bold account is not allowed to open this lock remotely.',
    fr: "Votre compte Bold n'a pas le droit d'ouvrir cette serrure à distance.",
    de: 'Ihr Bold-Konto darf dieses Schloss nicht aus der Ferne öffnen.',
    es: 'Su cuenta Bold no tiene permiso para abrir esta cerradura a distancia.',
  },
  [BOLD_ERRORS.UNKNOWN_LOCK]: {
    en: 'This lock is unknown to the Bold account.',
    fr: 'Cette serrure est inconnue du compte Bold.',
    de: 'Dieses Schloss ist dem Bold-Konto unbekannt.',
    es: 'Esta cerradura es desconocida para la cuenta Bold.',
  },
  [BOLD_ERRORS.API]: {
    en: 'The Bold cloud did not answer as expected, try again later.',
    fr: "Le cloud Bold n'a pas répondu comme prévu, réessayez plus tard.",
    de: 'Die Bold-Cloud hat nicht wie erwartet geantwortet, versuchen Sie es später erneut.',
    es: 'La nube de Bold no respondió como se esperaba, inténtelo más tarde.',
  },
};

/** The translated explanation of an error, Bold or not. */
export function errorMessage(err) {
  const code = err instanceof BoldError ? err.code : BOLD_ERRORS.API;
  return ERROR_MESSAGES[code] ?? ERROR_MESSAGES[BOLD_ERRORS.API];
}

/** Apply `format(text)` to every language of a message. */
function mapMessage(message, format) {
  return Object.fromEntries(Object.entries(message).map(([lang, text]) => [lang, format(text)]));
}

export const MESSAGES = {
  connected: (count) => ({
    en: `Connected to Bold: ${count} lock(s) found.`,
    fr: `Connecté à Bold : ${count} serrure(s) trouvée(s).`,
    de: `Mit Bold verbunden: ${count} Schloss/Schlösser gefunden.`,
    es: `Conectado a Bold: ${count} cerradura(s) encontrada(s).`,
  }),
  awaitingAuthorization: (redirectUri) =>
    mapMessage(
      {
        en: 'Waiting for the Bold authorization. Redirect URI to give Bold: ',
        fr: "En attente de l'autorisation Bold. URI de redirection à fournir à Bold : ",
        de: 'Warten auf die Bold-Autorisierung. Weiterleitungs-URI für Bold: ',
        es: 'Esperando la autorización de Bold. URI de redirección para Bold: ',
      },
      (text) => `${text}${redirectUri}`,
    ),
  redirectUriHint: (redirectUri) =>
    mapMessage(
      {
        en: ' Redirect URI to give Bold: ',
        fr: ' URI de redirection à fournir à Bold : ',
        de: ' Weiterleitungs-URI für Bold: ',
        es: ' URI de redirección para Bold: ',
      },
      (text) => `${text}${redirectUri}`,
    ),
  unlocked: (name, seconds) => ({
    en: `${name} unlocked for ${seconds} s.`,
    fr: `${name} déverrouillée pour ${seconds} s.`,
    de: `${name} für ${seconds} s entriegelt.`,
    es: `${name} desbloqueada durante ${seconds} s.`,
  }),
  locked: (name) => ({
    en: `${name} locked.`,
    fr: `${name} verrouillée.`,
    de: `${name} verriegelt.`,
    es: `${name} bloqueada.`,
  }),
};

/** Concatenate two multi-language messages, language by language. */
export function joinMessages(first, second) {
  return Object.fromEntries(
    Object.entries(first).map(([lang, text]) => [lang, `${text}${second[lang] ?? second.en}`]),
  );
}
