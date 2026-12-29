// What the list of servers says otherwise on an iPhone or iPad: where its settings are, and how it takes a certificate. The
// rest is in launcher.js, which looks here first. No module, so that it is there before that.
(() => {
  // An iPad gives itself out as a Mac, which has no touch screen.
  const { userAgent = "", maxTouchPoints = 0 } = navigator;
  if (!/iPhone|iPad|iPod/.test(userAgent) && !(/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return;

  const TEXT = {
    en: {
      localNetworkHint:
        "If the server is on your home network: iOS must allow Whispmind to reach it (Settings, Privacy & Security, Local Network). Then try again.",
      unverified:
        "Whispmind could not confirm this server's HTTPS certificate. If it comes from your own certificate authority, install that authority's certificate on this device first and turn it on under Settings, General, About, Certificate Trust Settings: iOS checks the certificate each time the server is opened, and opens nothing it does not trust.",
      stuckAuthorityHint:
        "If nothing opens: this device may not trust the server's HTTPS certificate, because Whispmind does not know the certificate authority that issued it. Install that authority's certificate on this device and turn it on under Settings, General, About, Certificate Trust Settings, then come back and choose the server again. If that is done, the server may be off or out of reach.",
    },
    fr: {
      localNetworkHint:
        "Si le serveur est sur votre réseau domestique : iOS doit autoriser Whispmind à l'atteindre (Réglages, Confidentialité et sécurité, Réseau local). Réessayez ensuite.",
      unverified:
        "Whispmind n'a pas pu confirmer le certificat HTTPS de ce serveur. S'il vient de votre propre autorité de certification, installez d'abord le certificat de cette autorité sur cet appareil et activez-le dans Réglages, Général, Informations, Réglages des certificats : iOS vérifie le certificat à chaque ouverture du serveur et n'ouvre rien à quoi il ne fait pas confiance.",
      stuckAuthorityHint:
        "Si rien ne s'ouvre : cet appareil ne fait peut-être pas confiance au certificat HTTPS du serveur, car Whispmind ne connaît pas l'autorité de certification qui l'a émis. Installez le certificat de cette autorité sur cet appareil et activez-le dans Réglages, Général, Informations, Réglages des certificats, puis revenez et choisissez de nouveau le serveur. Si c'est déjà fait, le serveur est peut-être éteint ou injoignable.",
    },
    de: {
      localNetworkHint:
        "Wenn der Server in deinem Heimnetz steht: iOS muss Whispmind den Zugriff darauf erlauben (Einstellungen, Datenschutz & Sicherheit, Lokales Netzwerk). Versuche es dann noch einmal.",
      unverified:
        "Whispmind konnte das HTTPS-Zertifikat dieses Servers nicht bestätigen. Stammt es von deiner eigenen Zertifizierungsstelle, installiere zuerst deren Zertifikat auf diesem Gerät und schalte es unter Einstellungen, Allgemein, Info, Zertifikatsvertrauenseinstellungen ein: iOS prüft das Zertifikat bei jedem Öffnen des Servers und öffnet nichts, dem es nicht vertraut.",
      stuckAuthorityHint:
        "Wenn sich nichts öffnet: Dieses Gerät vertraut dem HTTPS-Zertifikat des Servers vielleicht nicht, denn Whispmind kennt dessen Zertifizierungsstelle nicht. Installiere das Zertifikat dieser Stelle auf dem Gerät und schalte es unter Einstellungen, Allgemein, Info, Zertifikatsvertrauenseinstellungen ein, komm dann zurück und wähle den Server noch einmal. Ist das schon geschehen, ist der Server vielleicht aus oder nicht erreichbar.",
    },
    es: {
      localNetworkHint:
        "Si el servidor está en tu red doméstica: iOS debe permitir que Whispmind llegue a él (Ajustes, Privacidad y seguridad, Red local). Después, vuelve a intentarlo.",
      unverified:
        "Whispmind no ha podido confirmar el certificado HTTPS de este servidor. Si procede de tu propia autoridad de certificación, instala antes el certificado de esa autoridad en este dispositivo y actívalo en Ajustes, General, Información, Ajustes de confianza de los certificados: iOS comprueba el certificado cada vez que se abre el servidor y no abre nada en lo que no confíe.",
      stuckAuthorityHint:
        "Si no se abre nada: puede que este dispositivo no confíe en el certificado HTTPS del servidor, porque Whispmind no conoce la autoridad de certificación que lo emitió. Instala el certificado de esa autoridad en este dispositivo y actívalo en Ajustes, General, Información, Ajustes de confianza de los certificados; luego vuelve y elige de nuevo el servidor. Si ya lo has hecho, puede que el servidor esté apagado o fuera de alcance.",
    },
    it: {
      localNetworkHint:
        "Se il server è nella tua rete di casa: iOS deve permettere a Whispmind di raggiungerlo (Impostazioni, Privacy e sicurezza, Rete locale). Poi riprova.",
      unverified:
        "Whispmind non ha potuto confermare il certificato HTTPS di questo server. Se proviene dalla tua autorità di certificazione, installa prima il certificato di quell'autorità su questo dispositivo e attivalo in Impostazioni, Generali, Info, Attendibilità certificati: iOS verifica il certificato a ogni apertura del server e non apre nulla di cui non si fida.",
      stuckAuthorityHint:
        "Se non si apre nulla: forse questo dispositivo non si fida del certificato HTTPS del server, perché Whispmind non conosce l'autorità di certificazione che l'ha emesso. Installa il certificato di quell'autorità su questo dispositivo e attivalo in Impostazioni, Generali, Info, Attendibilità certificati, poi torna qui e scegli di nuovo il server. Se l'hai già fatto, il server potrebbe essere spento o irraggiungibile.",
    },
    tr: {
      localNetworkHint:
        "Sunucu ev ağınızdaysa: iOS, Whispmind'ın ona ulaşmasına izin vermelidir (Ayarlar, Gizlilik ve Güvenlik, Yerel Ağ). Ardından yeniden deneyin.",
      unverified:
        "Whispmind bu sunucunun HTTPS sertifikasını doğrulayamadı. Sertifika kendi sertifika yetkilinizden geliyorsa önce o yetkilinin sertifikasını bu cihaza yükleyin ve Ayarlar, Genel, Hakkında, Sertifika Güven Ayarları bölümünden etkinleştirin: iOS, sunucu her açıldığında sertifikayı kontrol eder ve güvenmediği hiçbir şeyi açmaz.",
      stuckAuthorityHint:
        "Hiçbir şey açılmıyorsa: Whispmind sertifikayı veren yetkiliyi tanımadığı için bu cihaz sunucunun HTTPS sertifikasına güvenmiyor olabilir. O yetkilinin sertifikasını bu cihaza yükleyin ve Ayarlar, Genel, Hakkında, Sertifika Güven Ayarları bölümünden etkinleştirin, sonra geri dönüp sunucuyu yeniden seçin. Bunu zaten yaptıysanız sunucu kapalı veya erişilemez olabilir.",
    },
    ar: {
      localNetworkHint:
        "إذا كان الخادم في شبكتك المنزلية: يجب أن يسمح iOS لـ Whispmind بالوصول إليه (الإعدادات، الخصوصية والأمان، الشبكة المحلية). ثم حاول مرة أخرى.",
      unverified:
        "لم يتمكن Whispmind من تأكيد شهادة HTTPS لهذا الخادم. إذا كانت صادرة عن مرجع مصدق خاص بك، فثبّت أولًا شهادة ذلك المرجع على هذا الجهاز وفعّلها في الإعدادات، عام، حول، إعدادات ثقة الشهادة: يتحقق iOS من الشهادة في كل مرة يُفتح فيها الخادم، ولا يفتح ما لا يثق به.",
      stuckAuthorityHint:
        "إذا لم يُفتح شيء: ربما لا يثق هذا الجهاز بشهادة HTTPS للخادم، لأن Whispmind لا يعرف المرجع المصدق الذي أصدرها. ثبّت شهادة ذلك المرجع على هذا الجهاز وفعّلها في الإعدادات، عام، حول، إعدادات ثقة الشهادة، ثم عُد واختر الخادم مرة أخرى. إذا كان ذلك قد تم، فربما يكون الخادم متوقفًا أو يتعذر الوصول إليه.",
    },
  };
  window.whispmindTexts = TEXT;

  // Come back to with a swipe, the page is as it was left, "Connecting to…" and all: the list is shown instead.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) location.replace("index.html?choose=1");
  });
})();
