import {cpSync,mkdirSync} from 'node:fs'
mkdirSync('public/vision',{recursive:true})
cpSync('node_modules/@mediapipe/tasks-vision/wasm','public/vision/wasm',{recursive:true})
