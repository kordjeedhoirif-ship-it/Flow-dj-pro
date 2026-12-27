import {refine} from './quality.js';
onmessage=({data})=>{
  refine(data);
  postMessage({parts:data},[...new Set(data.flat().map(a=>a.buffer))]);
};
