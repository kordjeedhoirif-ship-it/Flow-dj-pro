// Two overlapping variable delay taps. Delay slope cancels the pitch change
// introduced by playbackRate, with identical tap positions for both channels.
export class Shifter {
  constructor(hz){
    this.size=Math.round(hz*.08);
    this.ring=[new Float32Array(this.size+8),new Float32Array(this.size+8)];
    this.index=this.phase=0;
  }
  render(input,output,rate){
    const len=this.ring[0].length, step=1-1/rate;
    for(let i=0;i<output[0].length;i++){
      const p=this.phase,q=(p+.5)%1,w=.5-.5*Math.cos(p*2*Math.PI);
      const a=this.index+len-2-p*this.size,b=this.index+len-2-q*this.size;
      const j=Math.floor(a),k=Math.floor(b);
      for(let c=0;c<output.length;c++){
        const buf=this.ring[c],x=(input[c]||input[0])?.[i]||0;
        buf[this.index]=x;
        const u=buf[j%len]+(a-j)*(buf[(j+1)%len]-buf[j%len]);
        const v=buf[k%len]+(b-k)*(buf[(k+1)%len]-buf[k%len]);
        output[c][i]=rate===1?x:u*w+v*(1-w);
      }
      this.index=(this.index+1)%len;
      this.phase=(p+step/this.size+1)%1;
    }
  }
}
if(typeof AudioWorkletProcessor!=='undefined'){
  registerProcessor('flow-lock',class extends AudioWorkletProcessor{
    static get parameterDescriptors(){return [{name:'speed',defaultValue:1,minValue:.5,maxValue:2,automationRate:'k-rate'}]}
    constructor(){super();this.shift=new Shifter(sampleRate)}
    process(inputs,outputs,params){
      this.shift.render(inputs[0],outputs[0],params.speed[0]);
      return false;
    }
  });
}
