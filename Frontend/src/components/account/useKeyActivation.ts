/**
 * Teclado en web: react-native-web solo activa con la barra espaciadora los Pressable que no son
 * role="button" (Enter ya lo convierte en onPress al soltar la tecla), así que un interruptor o una
 * opción necesitan atender solo el Espacio. `onKeyDown` no está en los tipos de React Native, por eso
 * se entrega como objeto para esparcir.
 */
export function keyActivation(onActivate: () => void) {
  return {
    onKeyDown: (event: { key: string; repeat?: boolean; preventDefault: () => void }) => {
      if (event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) onActivate();
    },
  } as object;
}
