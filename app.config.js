const {assertPublicEnvironment}=require('./scripts/check-public-env.cjs');
module.exports=({config})=>{
 assertPublicEnvironment(process.env);
 return config;
};
