// The workspace hoists the preset, while Router can remain local to mobile.
const {createRequire}=require("node:module")
const preset=createRequire(require.resolve("babel-preset-expo"))
let plugins=[]
try {preset.resolve("expo-router")}catch{
  plugins=[require("babel-preset-expo/build/expo-router-plugin").expoRouterBabelPlugin]
}
module.exports={presets:["babel-preset-expo"],plugins}
