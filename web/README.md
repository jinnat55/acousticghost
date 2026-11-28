Source of the 3D hero scene (Three.js). Rebuild the bundle used by the app:
`npm i three esbuild && npx esbuild web/scene.js --bundle --minify --format=iife --outfile=acousticghost/static/scene.bundle.js`
