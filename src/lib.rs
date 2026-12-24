use wasm_bindgen::prelude::*;
#[wasm_bindgen]
pub fn cross_gain(x:f32,deck:u32)->f32{let a=x.clamp(0.0,1.0)*std::f32::consts::FRAC_PI_2;if deck==0{a.cos()}else{a.sin()}}
#[wasm_bindgen]
pub fn peaks(samples:&[f32],bins:usize)->Vec<f32>{if bins==0||samples.is_empty(){return vec![];} (0..bins).map(|i|{let start=i*samples.len()/bins;let end=((i+1)*samples.len()/bins).max(start+1).min(samples.len());samples[start..end].iter().fold(0.0_f32,|p,&s|p.max(s.abs()))}).collect()}
#[wasm_bindgen]
pub fn estimate_bpm(samples:&[f32],sample_rate:f32)->f32{if !sample_rate.is_finite()||sample_rate<100.0{return 0.0;}let hop=(sample_rate/100.0).round() as usize;let mut previous=0.0_f32;let env:Vec<f32>=samples.chunks_exact(hop).take(9000).map(|c|{let energy=c.iter().step_by(8).map(|s|s.abs()).sum::<f32>();let onset=(energy-previous).max(0.0);previous=energy;onset}).collect();if env.len()<200{return 0.0;}let mut best=0.0;let mut lag=0;for k in 30..=86{let score=env[k..].iter().zip(&env).map(|(a,b)|a*b).sum::<f32>()/(env.len()-k) as f32;if score>best{best=score;lag=k;}}if lag==0{0.0}else{60.0*sample_rate/hop as f32/lag as f32}}
#[cfg(test)] mod tests{use super::*;#[test]fn mix(){assert!((cross_gain(0.5,0).powi(2)+cross_gain(0.5,1).powi(2)-1.0).abs()<1e-6);}#[test]fn peak(){assert_eq!(peaks(&[-0.5,0.2,0.8,0.1],2),vec![0.5,0.8]);}}