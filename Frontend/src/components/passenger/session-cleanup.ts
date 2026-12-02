import { clearActiveLinkId, readActiveLinkId, unlink } from '@/services/linksService';
import { unregisterPushToken } from '@/services/notificationsService';
import { takeRegisteredPushToken } from '@/services/pushService';
import { addSessionEndHandler } from '@/services/session';

addSessionEndHandler(async (ctx) => {
  const headers = { Authorization: `Bearer ${ctx.authToken}` };

  const cleanupPush = async () => {
    const token = takeRegisteredPushToken();
    if (token) {
      await unregisterPushToken(token, { headers }).catch(() => {});
    }
  };

  const cleanupGuestLink = async () => {
    // Las vinculaciones de cuenta se conservan para retomarlas al volver.
    if (ctx.kind !== 'guest') return;
    const linkId = await readActiveLinkId();
    // Se limpia antes del unlink para no borrar una vinculación nueva si la red tarda.
    await clearActiveLinkId();
    if (linkId !== null) {
      await unlink(linkId, { headers }).catch(() => {});
    }
  };

  await Promise.allSettled([cleanupPush(), cleanupGuestLink()]);
});
