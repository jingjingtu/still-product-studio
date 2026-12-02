export async function compressImage(file) {
 if(!file)throw new Error('请先选择一张商品照片');
 if(file.size>50_000_000)throw new Error('原图超过 50 MB，请选择较小的照片');
 if(!/image\/(jpeg|png|webp|gif|heic|heif|avif|bmp)/i.test(file.type)&&!(/\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name)))throw new Error('请选择 JPG、PNG、WebP 或手机 HEIC 照片');
 let source=file, bitmap;
 try {bitmap=await createImageBitmap(source,{imageOrientation:'from-image'});}
 catch {
  if(/heic|heif/i.test(file.type+' '+file.name)) {
   const {default:heic2any}=await import('heic2any');
   const result=await heic2any({blob:file,toType:'image/jpeg',quality:.92});
   source=Array.isArray(result)?result[0]:result;
   bitmap=await createImageBitmap(source);
  } else throw new Error('无法读取这张图片，请换一张有效的商品照片');
 }
 const canvas=document.createElement('canvas');
 let scale=Math.min(1,2560/Math.max(bitmap.width,bitmap.height));
 const originalSize=file.size;
 try {
  for(let attempt=0;attempt<8;attempt++) {
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   for(const quality of [.92,.82,.7,.58]) {
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(blob && blob.size<=3_000_000) return {file:new File([blob],'product.jpg',{type:'image/jpeg'}),originalSize,size:blob.size,name:file.name,width:canvas.width,height:canvas.height};
   }
   scale*=.75;
  }
  throw new Error('图片压缩失败，请换一张图片');
 } finally {bitmap.close();canvas.width=canvas.height=0;}
}
