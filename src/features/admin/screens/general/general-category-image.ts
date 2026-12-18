import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import {ImageManipulator,SaveFormat} from 'expo-image-manipulator';

export async function prepareCategoryImage(source:'photos'|'files'):Promise<string|null>{
 let uri:string,size:number|undefined;
 if(source==='photos'){
  const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:1});
  if(result.canceled||!result.assets[0])return null;
  uri=result.assets[0].uri;size=result.assets[0].fileSize;
 }else{
  const result=await DocumentPicker.getDocumentAsync({type:'image/*',copyToCacheDirectory:true,multiple:false});
  if(result.canceled||!result.assets[0])return null;
  uri=result.assets[0].uri;size=result.assets[0].size;
 }
 if(size!=null&&size>20*1024*1024)throw Error('Choose an image smaller than 20 MB.');
 const initial=ImageManipulator.manipulate(uri);
 const original=await initial.renderAsync();
 const edge=Math.min(original.width,original.height);
 if(!Number.isFinite(edge)||edge<1)throw Error('This file is not a readable image.');
 const cropped=ImageManipulator.manipulate(original);
 cropped.crop({originX:Math.floor((original.width-edge)/2),originY:Math.floor((original.height-edge)/2),width:edge,height:edge}).resize({width:256,height:256});
 const image=await cropped.renderAsync();
 for(const compress of [0.78,0.58,0.38]){
  const result=await image.saveAsync({format:SaveFormat.JPEG,base64:true,compress});
  if(result.base64&&result.base64.startsWith('/9j/')&&result.base64.length<=87384)return result.base64;
 }
 throw Error('The image could not be compressed to a category thumbnail. Choose another photo.');
}
