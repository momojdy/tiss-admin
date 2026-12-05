import React, { useRef, useState, type ReactNode, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

type Props = {
  copy: Record<string,string>;
  slogan: ReactNode;
  scan: ReactNode;
  camera: ReactNode;
  barStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  buttonStyle?: StyleProp<ViewStyle>;
  buttonTextStyle?: StyleProp<TextStyle>;
};

/** Phase 3.1 only: local input and submit boundary. No search provider, history or analytics. */
export function HomeSearchInput({copy,slogan,scan,camera,barStyle,inputStyle,buttonStyle,buttonTextStyle}:Props) {
  const input=useRef<ComponentRef<typeof TextInput>>(null);
  const latest=useRef('');
  const [query,setQuery]=useState('');
  const [focused,setFocused]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  const change=(value:string)=>{
    latest.current=value;
    setQuery(value);
    setUnavailable(false);
  };
  const submit=(value=latest.current)=>{
    if(!value.trim()){
      setUnavailable(false);
      input.current?.focus();
      return;
    }
    // Preserve the draft; this is a truthful pending integration, not a search result.
    setUnavailable(true);
    input.current?.blur();
  };
  return <View>
    <View style={[styles.bar,barStyle]}>
      <View style={styles.scan}>{scan}</View>
      <View style={styles.dividerWrap}><View style={styles.divider}/></View>
      <View style={styles.inputSlot}>
        {!focused&&query.length===0?<View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{slogan}</View>:null}
        <TextInput ref={input} testID="home-search-input" accessibilityLabel={copy.search_input_label}
          value={query} onChangeText={change} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
          onSubmitEditing={event=>submit(event.nativeEvent.text)} returnKeyType="search" submitBehavior="submit" blurOnSubmit={false}
          multiline={false} autoCorrect={false} selectionColor="#BF008E" underlineColorAndroid="transparent"
          style={[styles.input,inputStyle]}/>
      </View>
      <View style={styles.camera}>{camera}</View>
      <Pressable testID="home-search-submit" accessibilityRole="button" accessibilityLabel={copy.search_button}
        onPress={()=>submit()} style={[styles.button,buttonStyle]}>
        <Text numberOfLines={1} style={[styles.buttonText,buttonTextStyle]}>{copy.search_button}</Text>
      </Pressable>
    </View>
    {unavailable?<Text testID="home-search-unavailable" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.status}>{copy.search_unavailable}</Text>:null}
  </View>;
}
const styles=StyleSheet.create({
  bar:{width:'100%',height:47,borderRadius:10,borderWidth:1.75,borderColor:'#DAAE67',flexDirection:'row',alignItems:'center',justifyContent:'space-evenly',paddingLeft:2,paddingRight:1.5,overflow:'hidden'},
  scan:{paddingLeft:3,flexShrink:0},
  dividerWrap:{paddingHorizontal:5,flexShrink:0},
  divider:{width:1.8,height:30,backgroundColor:'rgba(204,204,204,0.8)'},
  inputSlot:{width:211.6,flexShrink:1,minWidth:0,height:47,position:'relative'},
  input:{position:'absolute',left:0,right:0,top:0,bottom:0,paddingHorizontal:3,paddingVertical:0,fontSize:14,fontStyle:'italic',color:'#000'},
  camera:{paddingTop:4,paddingRight:4,flexShrink:0},
  button:{height:30,width:56,flexShrink:0,marginRight:1.5,borderRadius:8,backgroundColor:'#BF008E',alignItems:'center',justifyContent:'center'},
  buttonText:{color:'#fff',fontSize:12},
  status:{color:'#605567',fontSize:11,marginTop:4,marginHorizontal:3},
});
