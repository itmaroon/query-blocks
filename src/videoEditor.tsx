import { addFilter } from '@wordpress/hooks';
import { InspectorControls } from '@wordpress/block-editor';
import { PanelBody, SelectControl } from '@wordpress/components';

const isFieldVideo = (name: string, attributes: any) => name === 'core/video' && /(?:^|\s)sp_field_/.test(attributes.className || '');
const ratio = (attributes: any) => attributes.style?.dimensions?.aspectRatio || '';

addFilter('editor.BlockEdit', 'itmar/query-video-ratio', (BlockEdit: any) => (props: any) => {
    if (!isFieldVideo(props.name, props.attributes)) return <BlockEdit {...props} />;
    return <><BlockEdit {...props} /><InspectorControls group="styles"><PanelBody title="動画の表示" initialOpen>
        <SelectControl label="動画の縦横比" value={ratio(props.attributes)} options={[
            {label:'動画本来の比率',value:''},
            {label:'横長（16:9）',value:'16 / 9'},
            {label:'縦長（9:16）',value:'9 / 16'},
            {label:'モバイル（390×844）',value:'390 / 844'},
            {label:'正方形（1:1）',value:'1 / 1'},
        ]} onChange={(value: string) => {
            const style = {...props.attributes.style}, dimensions = {...style.dimensions};
            if (value) dimensions.aspectRatio = value; else delete dimensions.aspectRatio;
            if (Object.keys(dimensions).length) style.dimensions = dimensions; else delete style.dimensions;
            props.setAttributes({style:Object.keys(style).length ? style : undefined});
        }} help="無音で自動・ループ再生します。比率を指定すると中央を基準に映像を切り抜きます。" />
    </PanelBody></InspectorControls></>;
});

addFilter('blocks.getSaveContent.extraProps', 'itmar/query-video-ratio', (props: any, blockType: any, attributes: any) => {
    if (isFieldVideo(blockType.name, attributes) && ratio(attributes)) {
        props.style = {...props.style, aspectRatio:ratio(attributes)};
    }
    return props;
});

addFilter('editor.BlockListBlock', 'itmar/query-video-ratio', (BlockListBlock: any) => (props: any) => {
    if (!isFieldVideo(props.name, props.attributes)) return <BlockListBlock {...props} />;
    return <BlockListBlock {...props} wrapperProps={{...props.wrapperProps,style:{...props.wrapperProps?.style,'--itmar-video-aspect':ratio(props.attributes) || 'auto'}}} />;
});
