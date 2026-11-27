Eres un ingeniero frontend senior. Trabaja sobre mi proyecto LIDINI Admin
(React + Vite + Tailwind CSS v4, componentes shadcn/Radix en src/components/ui,
fuente Inter, PWA). Objetivo: que TODA la app se vea y se sienta nativa en
móvil, y ordenada y compacta en laptop, sin romper funcionalidad.
0. ESTADO ACTUAL (puntos de partida medidos)
Hay ~2.637 valores arbitrarios tipo [Npx] en src (text-[13px], h-[40px]...).
Hay ~417 usos de text-[10px], text-[10.5px] y text-[11px].
index.css tiene html { font-size: 16px } (debe ser 100%).
Button default es h-9 (36px); Input es h-9 con text-sm (14px, causa zoom
en iPhone); hay 16 usos de min-h-screen/h-screen.
No existe tap-highlight, touch-action ni overscroll-behavior en index.css.
ATENCIÓN: una revisión anterior COMPACTÓ el diseño (paddings más chicos,
títulos de 22px a 20px, iconos más pequeños, tabs de text-base a text-sm,
Card del login de p-6 a p-4). Eso va en contra de este prompt. En móvil NO
reduzcas paddings, alturas ni tamaños de icono respecto a las medidas de
abajo. La compactación solo se permite desde md (laptop) en adelante.
Si un archivo quedó más chico que estas medidas en móvil, súbelo.
1. REGLAS GENERALES
Mobile-first. Breakpoints: base (<640px), sm 640, md 768, lg 1024, xl 1280.
Móvil = menor a md. Laptop = md en adelante.
No cambies lógica, props, rutas ni textos. Solo clases, estilos y estructura
visual. Si un cambio exige tocar lógica, avísame y no lo hagas.
No agregues dependencias nuevas.
Cambia primero src/index.css y los componentes base de src/components/ui
para que los cambios se propaguen. Después revisa las vistas (src/views) y
los demás componentes (src/components).
No toques src/components/videojs (reproductor de terceros).
2. REGLA ESTRICTA: REM OBLIGATORIO
Todo tamaño de texto, alto, ancho, padding, margin, gap y radio va en rem.
Usa la escala de Tailwind (text-sm, h-11, p-4, rounded-xl), que ya es rem.
Prohibido crear valores arbitrarios en px como text-[13px], h-[40px] o
w-[320px]. Conviértelos a rem (text-[0.8125rem], h-10, w-80).
Excepciones permitidas en px: border de 1px, ring, outline, sombras, blur.
Equivalencias (base 16px): 10px=0.625rem, 11px=0.6875rem, 12px=0.75rem,
13px=0.8125rem, 14px=0.875rem, 15px=0.9375rem, 16px=1rem, 18px=1.125rem,
20px=1.25rem, 24px=1.5rem, 36px=2.25rem, 40px=2.5rem, 44px=2.75rem, 48px=3rem.
En src/index.css cambia html { font-size: 16px } por font-size: 100% para
respetar el tamaño de letra que el usuario eligió. Convierte a rem los
font-size en px de body, input, select y textarea.
Los valores en px que aparecen abajo son solo referencia: impleméntalos en rem.
3. TIPOGRAFÍA
Texto base: 16px en móvil, 15px en laptop.
Mínimo absoluto en móvil: 12px (text-xs). Reemplaza text-[10px],
text-[10.5px] y text-[11px] por text-xs en móvil (puede quedar un tamaño
menor en laptop solo si es una etiqueta secundaria).
Texto secundario: 13–14px móvil, 13px laptop.
H1: 22–24px móvil, 28–30px laptop. H2: 18–20px móvil, 20–24px laptop.
Título de tarjeta o modal: 16–18px. Número de KPI: 24–28px móvil,
28–32px laptop.
Interlineado: 1.5 en párrafos, 1.2–1.3 en títulos.
Ancho máximo de lectura: 60–75 caracteres (max-w-prose donde aplique).
4. CONTROLES (src/components/ui)
Button: default h-11 móvil / md:h-9 laptop. sm: h-10 / md:h-8.
xs: h-9 / md:h-7. Icon: size-11 / md:size-9. Texto 14px móvil, 13px laptop.
Todo elemento tocable debe medir al menos 44×44px en móvil (si el icono es
pequeño, amplía el área táctil con padding o un pseudo-elemento).
Input, Textarea y campos de formulario: h-11 móvil, md:h-9 o md:h-10 laptop.
En móvil el texto debe ser text-base (16px) para que iPhone NO haga zoom al
enfocar; en laptop md:text-sm. Hoy input.tsx tiene text-sm y anula el 16px
de index.css: corrígelo.
Select, Dropdown, Popover y Command: opciones de 44px de alto en móvil y
32–36px en laptop. Ancho máximo calc(100vw - 1.5rem).
Checkbox, Radio, Switch y Toggle: área táctil de 44px aunque lo visual sea
de 20–24px.
Tabs y sub-tabs (MainTabsNav, SubTabsNav): 44px de alto en móvil con scroll
horizontal sin barra; 36–40px en laptop. Texto text-base en móvil.
Badge: 22–24px de alto en móvil, 20–22px en laptop; texto 12px / 11px.
Avatar: 32–40px móvil, 28–36px laptop. Iconos en línea: 20px móvil,
16–18px laptop.
Radios: botones e inputs rounded-xl (12px) en móvil y 8–12px en laptop;
tarjetas 12–16px.
5. NAVEGACIÓN Y LAYOUT
Header móvil: 48–56px + env(safe-area-inset-top), botones de 44px.
Header laptop: 40–48px.
Drawer móvil: 85% del ancho, máximo 20rem, con safe-area arriba y abajo.
Ítems de 48px de alto, texto 15–16px, icono 22px.
Sidebar laptop: 15–17.5rem expandida, 4–4.5rem colapsada. Ítems de 36–40px,
texto 13–14px, icono 18px.
Barra inferior fija en móvil (si existe): 56–64px + env(safe-area-inset-bottom).
Márgenes laterales de página: 12–16px móvil, 24–32px laptop. Contenido
centrado con max-w de 75–80rem.
Espacio entre tarjetas: 12px móvil, 16px laptop. Entre secciones: 16–24px
móvil, 24–32px laptop. Padding de tarjeta: 12–16px móvil, 16–20px laptop.
Cards de login/registro/onboarding: p-5 o p-6 en móvil.
Reemplaza min-h-screen y h-screen por min-h-dvh y h-dvh.
Cero scroll horizontal de la página en 320px de ancho.
6. MODALES, HOJAS Y PANELES
Diálogo de confirmación: centrado, ancho calc(100% - 2rem), máximo 25rem.
Diálogo de formulario: pantalla completa o bottom sheet en móvil (h-dvh,
rounded-none, o radio superior de 20–24px con asa de 36×4px); centrado de
35–39rem en laptop.
Sheet lateral: 100% en móvil, 30–35rem en laptop.
Pie de modal: botones a ancho completo y 48px de alto en móvil, con
pb-[max(1rem,env(safe-area-inset-bottom))]; alineados a la derecha y de
36–40px en laptop.
Toasts: arriba y casi a ancho completo en móvil; esquina de 22–25rem en laptop.
7. DATOS Y CONTENIDO
Tablas: en móvil conviértelas en tarjetas apiladas o usa scroll horizontal
con la primera columna fija. Laptop: tabla completa, filas de 44–48px.
Listas: filas de 56–64px en móvil, 44–52px en laptop.
Tarjetas KPI: grid-cols-2 en móvil, 4 en laptop.
Gráficos: alto 180–220px móvil, 280–360px laptop; ejes de 11–12px.
Imágenes: max-w-full, h-auto, object-cover, aspect-ratio fijo (1:1 o 4:5 en
productos), loading="lazy" excepto la primera visible.
Miniatura de producto: 56–64px móvil, 40–48px laptop.
8. SENSACIÓN NATIVA EN MÓVIL
En index.css (@layer base): -webkit-tap-highlight-color: transparent;
touch-action: manipulation en button, a y [role="button"];
overscroll-behavior-y: none en body.
select-none en botones, tabs y elementos de navegación.
Estados :active visibles (active:scale-[0.98] y cambio de fondo). El hover
no debe ser la única señal de interacción.
Respeta safe-area en todo elemento fijo (top, bottom, left, right).
Respeta prefers-reduced-motion en las animaciones.
Foco visible con teclado (focus-visible:ring) en todos los controles.
9. CÓMO TRABAJAR
Inventario primero: lista los archivos con text-[10px], text-[11px], h-7,
h-8, min-h-screen, cualquier valor [Npx] y botones o íconos menores a 44px
en móvil, con la cantidad de cada uno. Compáralo con la sección 0.
Orden de cambios: index.css → ui/* → Header, MobileTopHeader,
MobileNavigationDrawer, MainTabsNav, SubTabsNav → vistas (empieza por
HomeView, ProductsView, CajaView, SettingsView y ChatbotView).
Tras cada bloque corre npm run lint (tsc --noEmit) y corrige los errores.
Verificación de rem: ejecuta
grep -rnE "\[[0-9.]+px\]" src --include=*.tsx --include=*.css
(excluye videojs) y convierte cada resultado, salvo las excepciones
permitidas. Muéstrame el conteo antes y después.
Verificación visual en anchos de 360, 390, 768, 1024 y 1440px (screenshots
con Playwright si está disponible).
Entrégame al final: lista de archivos modificados, antes/después de los
cambios importantes y cualquier lugar donde NO apliqué una regla, con el motivo.