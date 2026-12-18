import type {NativeScrollEvent} from 'react-native';
export function nearShoppingEnd({contentOffset,contentSize,layoutMeasurement}:NativeScrollEvent){
 return layoutMeasurement.height>0&&contentSize.height-contentOffset.y-layoutMeasurement.height<=360;
}
