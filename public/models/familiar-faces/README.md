These browser model files are loaded locally for opt-in familiar-face matching.

- BlazeFace detector and FaceMesh landmark models are distributed by the MediaPipe project: https://github.com/tensorflow/tfjs-models/tree/master/blazeface and https://github.com/tensorflow/tfjs-models/tree/master/facemesh.
- FaceRes descriptor model was converted from HSE_FaceRec_tf by Human: https://github.com/HSE-asavchenko/HSE_FaceRec_tf and https://github.com/vladmandic/human.

The Human library and its model assets have their own license terms; see the linked upstream repositories and the package license before redistributing this app. Face matching runs only after the user presses the matching button. Descriptors are used in memory and are not saved.
